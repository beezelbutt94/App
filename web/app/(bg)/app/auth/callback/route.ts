import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { classifyAuthFailure, type LoginIssue } from "@/lib/authFeedback";

function loginFailure(request: NextRequest, issue: LoginIssue, cookies?: NextResponse) {
  const target = new URL("/app/login", request.nextUrl.origin);
  target.searchParams.set("error", issue);
  const response = NextResponse.redirect(target, { status: 303 });
  response.headers.set("cache-control", "no-store");
  for (const cookie of cookies?.cookies.getAll() ?? []) response.cookies.set(cookie);
  return response;
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const providerError = [query.get("error"), query.get("error_code"), query.get("error_description")]
    .filter(Boolean).join(" ");
  if (providerError) return loginFailure(request, classifyAuthFailure(providerError));
  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const tokenType = query.get("type");
  const validEmailType = tokenType === "email" || tokenType === "magiclink" || tokenType === "recovery";
  if (!code && !(tokenHash && validEmailType)) return loginFailure(request, "expired_link");

  // Only allow the dedicated recovery page. Never redirect to a user-supplied URL.
  const destination = query.get("next") === "/app/password-reset" ? "/app/password-reset" : "/app";
  const response = NextResponse.redirect(new URL(destination, request.nextUrl.origin), { status: 303 });
  response.headers.set("cache-control", "no-store");
  const client = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => {
        for (const { name, value, options } of items) {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        }
      },
    },
  });
  try {
    // Email templates may link directly to this server endpoint using TokenHash; exchange it
    // only through Supabase, never consume tokens or redirect destinations supplied by the caller.
    const { error } = code
      ? await client.auth.exchangeCodeForSession(code)
      : await client.auth.verifyOtp({ token_hash: tokenHash!, type: tokenType as "email" | "magiclink" | "recovery" });
    if (error) return loginFailure(request, classifyAuthFailure(error.message, "expired_link"), response);
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) return loginFailure(request, "login_failed", response);
    return response;
  } catch {
    return loginFailure(request, "login_failed", response);
  }
}

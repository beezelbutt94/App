import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isAdmin } from "@/lib/adminAccess";
import { classifyAuthFailure, type LoginIssue } from "@/lib/authFeedback";

function failed(request: NextRequest, issue: LoginIssue): NextResponse {
  const url = new URL("/admin/login", request.nextUrl.origin);
  url.searchParams.set("error", issue);
  return NextResponse.redirect(url, { status: 303 });
}

/** OAuth PKCE and token-hash email callback. Always land on a real page, never a blank response. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const providerError = [query.get("error"), query.get("error_code"), query.get("error_description")]
    .filter(Boolean).join(" ");
  if (providerError) return failed(request, classifyAuthFailure(providerError));

  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const type = query.get("type");
  if (!code && !(tokenHash && (type === "email" || type === "magiclink" || type === "recovery")))
    return failed(request, "expired_link");

  // Set the refreshed cookies on the SAME response returned by this route. This is required
  // for the admin middleware to see the session on the very next request.
  const response = NextResponse.redirect(new URL("/admin", request.nextUrl.origin), { status: 303 });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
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
    const result = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type as "email" | "magiclink" | "recovery" });
    if (result.error) return failed(request, classifyAuthFailure(result.error.message, "expired_link"));

    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return failed(request, "login_failed");
    if (!user.email || !user.email_confirmed_at || !isAdmin(user.email)) {
      const denied = new URL("/admin/login", request.nextUrl.origin);
      denied.searchParams.set("denied", "1");
      return NextResponse.redirect(denied, { status: 303 });
    }

    return response;
  } catch {
    return failed(request, "login_failed");
  }
}

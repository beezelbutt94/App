import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isAdmin } from "@/lib/adminAccess";
import { classifyAuthFailure, type LoginIssue } from "@/lib/authFeedback";

function redirectWithCookies(url: URL, cookiesFrom?: NextResponse): NextResponse {
  const response = NextResponse.redirect(url, { status: 303 });
  response.headers.set("cache-control", "no-store");
  for (const cookie of cookiesFrom?.cookies.getAll() ?? []) response.cookies.set(cookie);
  return response;
}

function failed(request: NextRequest, issue: LoginIssue, cookiesFrom?: NextResponse): NextResponse {
  const url = new URL("/admin/login", request.nextUrl.origin);
  url.searchParams.set("error", issue);
  return redirectWithCookies(url, cookiesFrom);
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
  const response = redirectWithCookies(new URL("/admin", request.nextUrl.origin));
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
    if (result.error) return failed(request, classifyAuthFailure(result.error.message, "expired_link"), response);

    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return failed(request, "login_failed", response);
    if (!user.email || !user.email_confirmed_at) {
      const denied = new URL("/admin/login?denied=1", request.nextUrl.origin);
      return redirectWithCookies(denied, response);
    }
    // No email allowlist for delegated staff. Private membership is evaluated server-side,
    // and this callback lands on MFA rather than ever granting dashboard access itself.
    if (process.env.STAFF_RBAC_ENABLED === "1") {
      const { data: rows, error: staffError } = await supabase.rpc("my_staff_profile");
      if (staffError || !Array.isArray(rows) || rows.length !== 1 ||
          typeof rows[0]?.staff_marker !== "string" ||
          !/^KYM-(?:OWN|STAFF)-[0-9A-F]{16}$/.test(rows[0].staff_marker)) {
        return redirectWithCookies(new URL("/admin/login?denied=1", request.nextUrl.origin), response);
      }
      return redirectWithCookies(new URL("/admin/mfa", request.nextUrl.origin), response);
    }
    if (!isAdmin(user.email)) {
      return redirectWithCookies(new URL("/admin/login?denied=1", request.nextUrl.origin), response);
    }
    return response;
  } catch {
    return failed(request, "login_failed", response);
  }
}

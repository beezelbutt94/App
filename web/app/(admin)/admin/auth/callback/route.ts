import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isAdmin } from "@/lib/adminAccess";
import { classifyAuthFailure, type LoginIssue } from "@/lib/authFeedback";

const CALLBACK_PATH = "/admin/auth/callback";
const CSRF_COOKIE = "kym-admin-email-csrf";
const emailTypes = ["email", "magiclink", "recovery"] as const;
type EmailType = typeof emailTypes[number];
const isEmailType = (value: unknown): value is EmailType =>
  typeof value === "string" && emailTypes.some((type) => type === value);
// Supabase token_hash is a SHA-256 hex digest, never arbitrary HTML or query content.
const validTokenHash = (value: unknown): value is string =>
  typeof value === "string" && /^(?:pkce_)?(?:[a-f0-9]{56}|[a-f0-9]{64})$/i.test(value);
const validCsrf = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
// Supabase session cookies (sb-<project>-auth-token, split into .0, .1… when large).
const SESSION_COOKIE = /^sb-.+-auth-token(?:\.\d+)?$/;

function redirectWithCookies(url: URL, cookiesFrom?: NextResponse): NextResponse {
  const response = NextResponse.redirect(url, { status: 303 });
  response.headers.set("cache-control", "no-store");
  for (const cookie of cookiesFrom?.cookies.getAll() ?? []) response.cookies.set(cookie);
  return response;
}

/** Expires every session cookie the browser sent or this response set, whether or not sign-out reached Supabase. */
function dropSession(request: NextRequest, response: NextResponse): NextResponse {
  const names = [...request.cookies.getAll(), ...response.cookies.getAll()].map((cookie) => cookie.name);
  for (const name of new Set(names.filter((name) => SESSION_COOKIE.test(name)))) {
    response.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  return response;
}

function failed(request: NextRequest, issue: LoginIssue, cookiesFrom?: NextResponse): NextResponse {
  const url = new URL("/admin/login", request.nextUrl.origin);
  url.searchParams.set("error", issue);
  return redirectWithCookies(url, cookiesFrom);
}

/**
 * A GET email link never creates a session: anyone can send a link to their own account, and following it
 * would sign the victim in as the sender. The page asks the browser to confirm with a same-origin POST.
 */
function confirmationPage(tokenHash: string, type: EmailType, csrf: string) {
  // Only known-safe strings enter the HTML: a hexadecimal hash (optional pkce_ prefix), a fixed type and hex CSRF.
  const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Confirm sign-in to КоШиЯм admin</title>
<style>body{font:16px system-ui,sans-serif;background:#f5f8f3;color:#193b2e;min-height:100vh;display:grid;place-items:center;margin:0}
main{max-width:460px;background:white;padding:2rem;border-radius:18px;box-shadow:0 6px 32px #183b251a;margin:1rem}
button{border:0;background:#226a45;color:white;border-radius:10px;padding:1rem;font:inherit;font-weight:700;cursor:pointer}
a{margin-left:1rem;color:#226a45}p{line-height:1.5}</style>
</head><body><main><h1>Confirm admin sign-in</h1>
<p>Continue only if you requested this email link. Confirming opens a session for the account the link belongs to.</p>
<form method="post" action="${CALLBACK_PATH}">
<input type="hidden" name="token_hash" value="${tokenHash}"/>
<input type="hidden" name="type" value="${type}"/>
<input type="hidden" name="csrf" value="${csrf}"/>
<button type="submit">Confirm and continue</button>
<a href="/admin/login">Cancel</a>
</form></main></body></html>`;
  return new NextResponse(body, { status: 200, headers: {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  } });
}

async function establishSession(
  request: NextRequest,
  credentials: { code: string } | { token_hash: string; type: EmailType },
) {
  // Set the refreshed cookies on the SAME response returned by this route. This is required
  // for the admin proxy to see the session on the very next request.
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
    const result = "code" in credentials
      ? await supabase.auth.exchangeCodeForSession(credentials.code)
      : await supabase.auth.verifyOtp(credentials);
    if (result.error) return failed(request, classifyAuthFailure(result.error.message, "expired_link"), response);

    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return failed(request, "login_failed", response);
    if (!user.email || !user.email_confirmed_at || !isAdmin(user.email)) {
      // The admin host keeps no session for an account that cannot use it ("local": other devices stay signed in).
      // Sign-out also revokes this session's refresh token; the cookies are expired below even when it fails.
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // A network failure leaves the refresh token to expire on its own; the browser still loses the session.
      }
      const denied = new URL("/admin/login", request.nextUrl.origin);
      denied.searchParams.set("denied", "1");
      return dropSession(request, redirectWithCookies(denied, response));
    }

    return response;
  } catch {
    return failed(request, "login_failed", response);
  }
}

/** OAuth PKCE callback, and the first step of a token-hash email link. Always lands on a real page. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const providerError = [query.get("error"), query.get("error_code"), query.get("error_description")]
    .filter(Boolean).join(" ");
  if (providerError) return failed(request, classifyAuthFailure(providerError));

  // A PKCE code only exchanges in the browser that holds its verifier cookie, so it cannot carry someone else's login.
  const code = query.get("code");
  if (code) return establishSession(request, { code });

  const tokenHash = query.get("token_hash");
  const type = query.get("type");
  if (!validTokenHash(tokenHash) || !isEmailType(type)) return failed(request, "expired_link");
  const csrf = randomBytes(32).toString("hex");
  const response = confirmationPage(tokenHash, type, csrf);
  response.cookies.set(CSRF_COOKIE, csrf, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: CALLBACK_PATH, maxAge: 600,
  });
  return response;
}

/** Second step of a token-hash email link: only a same-origin form POST with the matching CSRF token signs in. */
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin ||
      !["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))) {
    return failed(request, "expired_link");
  }
  try {
    const form = await request.formData();
    const tokenHash = form.get("token_hash");
    const type = form.get("type");
    const csrf = form.get("csrf");
    const saved = request.cookies.get(CSRF_COOKIE)?.value;
    if (!validTokenHash(tokenHash) || !isEmailType(type) || !validCsrf(csrf) || !validCsrf(saved) ||
        !timingSafeEqual(Buffer.from(csrf), Buffer.from(saved))) {
      return failed(request, "expired_link");
    }
    const response = await establishSession(request, { token_hash: tokenHash, type });
    response.cookies.set(CSRF_COOKIE, "", {
      httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: CALLBACK_PATH, maxAge: 0,
    });
    return response;
  } catch {
    return failed(request, "expired_link");
  }
}

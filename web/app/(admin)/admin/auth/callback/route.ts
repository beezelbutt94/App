import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isAdmin } from "@/lib/adminAccess";
import { classifyAuthFailure, type LoginIssue } from "@/lib/authFeedback";
import { randomBytes, timingSafeEqual } from "node:crypto";

type EmailType = "email" | "magiclink" | "recovery";
const emailType = (value: string | null): value is EmailType => value === "email" || value === "magiclink" || value === "recovery";
const tokenHashValid = (value: string | null): value is string => typeof value === "string" && /^(?:pkce_)?(?:[a-f0-9]{56}|[a-f0-9]{64})$/i.test(value);
const csrfCookie = "kym-admin-email-csrf";
const callbackPath = "/admin/auth/callback";

function redirectWithCookies(url: URL, cookiesFrom?: NextResponse): NextResponse {
  const response = NextResponse.redirect(url, { status: 303 });
  response.headers.set("cache-control", "no-store");
  response.headers.set("referrer-policy", "no-referrer");
  for (const cookie of cookiesFrom?.cookies.getAll() ?? []) response.cookies.set(cookie);
  return response;
}

function failed(request: NextRequest, issue: LoginIssue, cookiesFrom?: NextResponse): NextResponse {
  const url = new URL("/admin/login", request.nextUrl.origin);
  url.searchParams.set("error", issue);
  return redirectWithCookies(url, cookiesFrom);
}

/** PKCE is bound to the browser verifier; an emailed bearer token needs explicit browser confirmation. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const providerError = [query.get("error"), query.get("error_code"), query.get("error_description")]
    .filter(Boolean).join(" ");
  if (providerError) return failed(request, classifyAuthFailure(providerError));

  const code = query.get("code");
  if (code) return establishSession(request, { code });
  const tokenHash = query.get("token_hash"), type = query.get("type");
  if (!tokenHashValid(tokenHash) || !emailType(type)) return failed(request, "expired_link");
  const csrf = randomBytes(32).toString("hex");
  // Interpolated values are a validated hash, fixed enum, random hex and fixed route strings.
  const response = new NextResponse(`<!doctype html><html lang="bg"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/><title>Потвърди администраторския вход</title>
<style>body{font:16px system-ui;background:#f5f8f3;color:#193b2e;margin:2rem}main{max-width:32rem;margin:auto}button{padding:1rem;font:inherit}p{line-height:1.5}</style>
</head><body><main><h1>Потвърди администраторския вход</h1>
<p>Продължи само ако ти поиска този имейл линк. Потвърждението отваря сесия за профила, към който принадлежи линкът.</p>
<form method="post" action="${callbackPath}"><input type="hidden" name="token_hash" value="${tokenHash}"/>
<input type="hidden" name="type" value="${type}"/><input type="hidden" name="csrf" value="${csrf}"/>
<button type="submit">Потвърди и продължи</button> <a href="/admin/login">Отказ</a></form></main></body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" },
  });
  response.cookies.set(csrfCookie, csrf, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: callbackPath, maxAge: 600 });
  return response;
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin ||
      !["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))) return failed(request, "expired_link");
  try {
    const form = await request.formData();
    const hash = form.get("token_hash"), type = form.get("type"), csrf = form.get("csrf");
    const saved = request.cookies.get(csrfCookie)?.value;
    if (typeof hash !== "string" || !tokenHashValid(hash) || typeof type !== "string" || !emailType(type) ||
        typeof csrf !== "string" || !/^[a-f0-9]{64}$/.test(csrf) || !saved || !/^[a-f0-9]{64}$/.test(saved) ||
        !timingSafeEqual(Buffer.from(csrf), Buffer.from(saved))) return failed(request, "expired_link");
    const response = await establishSession(request, { token_hash: hash, type });
    response.cookies.set(csrfCookie, "", { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: callbackPath, maxAge: 0 });
    return response;
  } catch { return failed(request, "expired_link"); }
}

async function establishSession(request: NextRequest, credentials: { code: string } | { token_hash: string; type: EmailType }) {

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
    const result = "code" in credentials
      ? await supabase.auth.exchangeCodeForSession(credentials.code)
      : await supabase.auth.verifyOtp(credentials);
    if (result.error) return rejected(failed(request, classifyAuthFailure(result.error.message, "expired_link")));

    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return rejected(failed(request, "login_failed"));
    if (!user.email || !user.email_confirmed_at || !isAdmin(user.email)) {
      const denied = new URL("/admin/login", request.nextUrl.origin);
      denied.searchParams.set("denied", "1");
      return rejected(redirectWithCookies(denied));
    }

    return response;
  } catch {
    return rejected(failed(request, "login_failed"));
  }

  async function rejected(destination: NextResponse) {
    // A denied/failed callback must never install newly minted session cookies.
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* discard client credentials even if revocation is unavailable */ }
    for (const cookie of response.cookies.getAll()) destination.cookies.set({ ...cookie, value: "", maxAge: 0 });
    return destination;
  }
}

import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { classifyAuthFailure, type LoginIssue } from "@/lib/authFeedback";

const allowedEmailTypes = ["signup", "email", "magiclink", "recovery", "invite", "email_change"] as const;
type EmailType = typeof allowedEmailTypes[number];
const isEmailType = (value: string | null): value is EmailType =>
  value !== null && allowedEmailTypes.some((type) => type === value);
// Supabase token_hash is a SHA-256 hex digest, not arbitrary HTML/query content.
const validTokenHash = (value: string | null): value is string =>
  typeof value === "string" && /^(?:pkce_)?(?:[a-f0-9]{56}|[a-f0-9]{64})$/i.test(value);

function loginFailure(request: NextRequest, issue: LoginIssue, cookies?: NextResponse) {
  const target = new URL("/app/login", request.nextUrl.origin);
  target.searchParams.set("error", issue);
  const response = NextResponse.redirect(target, { status: 303 });
  response.headers.set("cache-control", "no-store");
  for (const cookie of cookies?.cookies.getAll() ?? []) response.cookies.set(cookie);
  return response;
}

/** The only pages a link may land on after a password-recovery email: fixed strings, never the caller's input. */
const RESET_PAGES = ["/app/password-reset", "/en/app/password-reset"] as const;
const resetPage = (next: string | null) => RESET_PAGES.find((page) => page === next) ?? null;

function destinationFor(emailType: EmailType | null, next: string | null) {
  return emailType === "recovery" ? resetPage(next) ?? "/app/password-reset" : "/app";
}

/**
 * Email confirmation links come from untrusted places. GET must never create
 * a session: an attacker could otherwise log a victim into the attacker's
 * account by getting them to follow an attacker-owned OTP link.
 */
function confirmationPage(tokenHash: string, type: EmailType, next: string | null, csrf: string) {
  // Only known-safe strings enter the HTML: 56/64 hexadecimal chars (optional pkce_ prefix), a fixed
  // email-type enum and a fixed next destination.
  const destination = destinationFor(type, next);
  const body = `<!doctype html>
<html lang="bg"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Потвърди входа в КоШиЯм</title>
<style>body{font:16px system-ui,sans-serif;background:#f5f8f3;color:#193b2e;min-height:100vh;display:grid;place-items:center;margin:0}
main{max-width:460px;background:white;padding:2rem;border-radius:18px;box-shadow:0 6px 32px #183b251a;margin:1rem}
button{border:0;background:#226a45;color:white;border-radius:10px;padding:1rem;font:inherit;font-weight:700;cursor:pointer}
a{margin-left:1rem;color:#226a45}p{line-height:1.5}</style>
</head><body><main><h1>Потвърждение на профила</h1>
<p>Продължи само ако ти поиска този имейл линк. При потвърждение може да бъде отворена сесия за профила, към който принадлежи линкът.</p>
<p>If you did not request this link, choose Cancel.</p>
<form method="post" action="/app/auth/callback">
<input type="hidden" name="token_hash" value="${tokenHash}"/>
<input type="hidden" name="type" value="${type}"/>
<input type="hidden" name="next" value="${destination}"/>
<input type="hidden" name="csrf" value="${csrf}"/>
<button type="submit">Потвърди и продължи</button>
<a href="/app/login">Отказ / Cancel</a>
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
  destination: string,
) {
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
    const { error } = "code" in credentials
      ? await client.auth.exchangeCodeForSession(credentials.code)
      : await client.auth.verifyOtp(credentials);
    if (error) return loginFailure(request, classifyAuthFailure(error.message, "expired_link"), response);
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) return loginFailure(request, "login_failed", response);
    return response;
  } catch {
    return loginFailure(request, "login_failed", response);
  }
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const providerError = [query.get("error"), query.get("error_code"), query.get("error_description")]
    .filter(Boolean).join(" ");
  if (providerError) return loginFailure(request, classifyAuthFailure(providerError));
  const code = query.get("code");
  if (code) return establishSession(request, { code }, resetPage(query.get("next")) ?? "/app");

  const tokenHash = query.get("token_hash");
  const type = query.get("type");
  if (!validTokenHash(tokenHash) || !isEmailType(type)) {
    return loginFailure(request, "expired_link");
  }
  const csrf = randomBytes(32).toString("hex");
  const response = confirmationPage(tokenHash, type, query.get("next"), csrf);
  response.cookies.set("kym-email-csrf", csrf, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    path: "/app/auth/callback", maxAge: 600,
  });
  return response;
}

export async function POST(request: NextRequest) {
  // CSRF prevention: explicit browser-owned POST required. Cross-origin and
  // originless forms cannot exchange attacker-provided tokens for sessions.
  if (request.headers.get("origin") !== request.nextUrl.origin ||
      !["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))) {
    return loginFailure(request, "expired_link");
  }
  try {
    const form = await request.formData();
    const tokenHash = form.get("token_hash");
    const type = form.get("type");
    if (typeof tokenHash !== "string" || !validTokenHash(tokenHash) ||
        typeof type !== "string" || !isEmailType(type)) {
      return loginFailure(request, "expired_link");
    }
    const csrf = form.get("csrf");
    const saved = request.cookies.get("kym-email-csrf")?.value;
    if (typeof csrf !== "string" || !/^[0-9a-f]{64}$/.test(csrf) ||
        !saved || !/^[0-9a-f]{64}$/.test(saved) ||
        !timingSafeEqual(Buffer.from(csrf), Buffer.from(saved)))
      return loginFailure(request, "expired_link");
    const next = form.get("next");
    const destination = destinationFor(type, typeof next === "string" ? next : null);
    const response = await establishSession(request, { token_hash: tokenHash, type }, destination);
    response.cookies.set("kym-email-csrf", "", {
      path: "/app/auth/callback", maxAge: 0, httpOnly: true,
      sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    });
    return response;
  } catch {
    return loginFailure(request, "expired_link");
  }
}

/**
 * GET /api/billing/return?status=success|cancelled|portal
 * Stripe needs an https return URL; this page hands control back to the app via its deep link.
 */
import { env } from "../../src/env.js";

export function GET(request: Request): Response {
  const url = new URL(request.url);
  const raw = url.searchParams.get("status");
  const status = raw === "success" || raw === "portal" ? raw : "cancelled";
  // Started on the website: go straight back to its account page. The status is one of three fixed words.
  if (url.searchParams.get("client") === "web") {
    return new Response(null, { status: 303, headers: {
      location: `${env().WEB_APP_URL.replace(/\/$/, "")}/app/account?billing=${status}`, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }
  const deepLink = `${env().APP_DEEP_LINK}?status=${status}`;
  // The public return URL is user-controlled. Display no payment outcome
  // and load no analytics scripts on a URL that may carry a checkout ID.
  const html = `<!doctype html><html lang="bg"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>КоШиЯм</title>
<meta http-equiv="refresh" content="0;url=${deepLink}">
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#f6f7f4;color:#1d2b1f}
a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:12px;background:#2e7d32;color:#fff;text-decoration:none}</style>
</head><body><main style="text-align:center"><h1>Провери абонамента си в КоШиЯм</h1><p>Check your subscription in KoShiYam.</p><a href="${deepLink}">Към приложението / Open the app</a></main></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store", "referrer-policy": "no-referrer",
      // No script, third-party resources or outgoing referrer.
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; " +
        "img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}

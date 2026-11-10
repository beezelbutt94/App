/**
 * GET /api/billing/return?status=success|cancelled|portal
 * Stripe needs an https return URL; this page hands control back to the app via its deep link.
 */
import { env } from "../../src/env.js";

const TEXT = {
  success: ["Плащането е успешно", "Payment successful"],
  cancelled: ["Плащането е отказано", "Payment cancelled"],
  portal: ["Готово", "Done"],
} as const;

export function GET(request: Request): Response {
  const url = new URL(request.url);
  const raw = url.searchParams.get("status");
  const status: keyof typeof TEXT = raw === "success" || raw === "portal" ? raw : "cancelled";
  const deepLink = `${env().APP_DEEP_LINK}?status=${status}`;
  const [bg, en] = TEXT[status];
  const html = `<!doctype html><html lang="bg"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>КоШиЯм</title>
<meta http-equiv="refresh" content="0;url=${deepLink}">
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#f6f7f4;color:#1d2b1f}
a{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:12px;background:#2e7d32;color:#fff;text-decoration:none}</style>
<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};</script>
<script defer src="/_vercel/insights/script.js"></script>
<script>window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments);};</script>
<script defer src="/_vercel/speed-insights/script.js"></script>
</head><body><main style="text-align:center"><h1>${bg}</h1><p>${en}</p><a href="${deepLink}">Към приложението / Open the app</a></main></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      // The only HTML the API serves: its own inline style and analytics stub, nothing from elsewhere.
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; " +
        "img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}

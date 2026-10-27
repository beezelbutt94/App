/**
 * GET /api/legal/document?doc=terms|privacy|eula|refund|disclaimer&lang=bg|en
 * Renders the legal documents from /legal as HTML (linked from the app, Stripe and the store listing).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { marked } from "marked";

const DOCS = {
  terms: "terms-of-service",
  privacy: "privacy-policy",
  eula: "eula",
  refund: "refund-and-cancellation-policy",
  disclaimer: "health-and-allergy-disclaimer",
} as const;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const doc = url.searchParams.get("doc") as keyof typeof DOCS | null;
  const lang = url.searchParams.get("lang") === "en" ? "en" : "bg";
  if (!doc || !(doc in DOCS)) return new Response("Not found", { status: 404 });
  const file = path.join(process.cwd(), "legal", lang, `${DOCS[doc]}.md`);
  let markdown: string;
  try {
    markdown = await readFile(file, "utf8");
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const body = await marked.parse(markdown);
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>КоШиЯм — ${DOCS[doc]}</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:0 auto;padding:24px 16px;line-height:1.55;color:#1d2b1f;background:#fff}
h1{font-size:1.6rem}h2{font-size:1.2rem;margin-top:2rem}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px}
@media (prefers-color-scheme: dark){body{background:#111512;color:#e7ece6}a{color:#8bd48f}}</style></head><body>${body}</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

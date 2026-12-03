/** Select dated Bulgarian supermarket issues, using text fetched from the issue itself. */
import { issueLink, STORES, type Chain } from "./brochure-sources.js";

export interface BrochureHit { url: string; pageText: string; title?: string }
export interface Brochure { chain: Chain; url: string; title: string; validFrom: string; validTo: string }

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? [y,pad(m),pad(d)].join("-") : null;
};
const months = ["януари","февруари","март","април","май","юни","юли","август","септември","октомври","ноември","декември"];
const range = /(?<!\d)(\d{1,2})\.(\d{1,2})\.?(?:(\d{4})\s*(?:г\.?)?)?\s*(?:-|–|—|до)\s*(\d{1,2})\.(\d{1,2})\.?(?:(\d{4}))?(?!\d)/g;

/** Require an unambiguous date range and a year printed by the retailer. Distinct advertised periods on
 * one page cannot be safely assigned to one issue. Explicit season-long catalogs remain eligible. */
export function parseValidity(text: string): { validFrom: string; validTo: string } | null {
  const numeric = text.toLowerCase().replace(/(\d{1,2})\s+(януари|февруари|март|април|май|юни|юли|август|септември|октомври|ноември|декември)(?:\s+(\d{4}))?/g,
    (_, d: string, month: string, y?: string) => d+"."+pad(months.indexOf(month)+1)+(y ? "."+y : ""));
  let result: { validFrom: string; validTo: string } | null = null;
  for (const m of numeric.matchAll(range)) {
    if (!m[3] && !m[6]) return null;
    const [d1,m1,d2,m2] = [m[1],m[2],m[4],m[5]].map(Number) as [number,number,number,number];
    const y1 = m[3] ? Number(m[3]) : Number(m[6]) - Number(m1 > m2);
    const y2 = m[6] ? Number(m[6]) : y1 + Number(m1 > m2);
    const from = iso(y1,m1,d1), to = iso(y2,m2,d2);
    if (!from || !to || to < from || Date.parse(to)-Date.parse(from) > 366*86_400_000) return null;
    if (result && (result.validFrom !== from || result.validTo !== to)) return null;
    result = { validFrom: from, validTo: to };
  }
  return result;
}

export function pickBrochures(hits: BrochureHit[], chain: string, today: string): Brochure[] {
  const out = new Map<string, Brochure>();
  for (const h of hits) {
    const link = issueLink(h.url);
    if (!link || link.chain !== chain || out.has(link.key)) continue;
    const window = parseValidity(h.pageText);
    if (!window || window.validTo < today) continue;
    const ddmm = (s: string) => s.slice(8)+"."+s.slice(5,7);
    out.set(link.key, { chain: link.chain, url: link.url, ...window,
      title: h.title && h.title.length >= 5 && h.title.length <= 180 ? h.title : "Брошура "+STORES[link.chain].name+": "+ddmm(window.validFrom)+" – "+ddmm(window.validTo) });
  }
  return [...out.values()];
}

export const sofiaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(now);

/** Extract issue links from directory anchors, then validate each absolute destination using the store rules. */
export function directoryIssues(html: string, directory: string, chain: Chain): string[] {
  const links = new Map<string,string>();
  for (const match of html.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi)) {
    try {
      const raw = (match[1] ?? match[2] ?? "").replace(/&amp;/gi, "&");
      const issue = issueLink(new URL(raw, directory).href);
      if (issue?.chain === chain) links.set(issue.key, issue.url);
    } catch { /* malformed anchor */ }
  }
  return [...links.values()];
}

/** Bounded HTML reader. Same-issue redirects may change www or tracking but cannot lend a different
 * page's dates to this one. Check Location before following. Directory URLs are curated and exact. */
export async function readRetailHtml(url: string, issueKey?: string, fetcher: typeof fetch = fetch): Promise<string> {
  const maxBytes = 1_500_000;
  let next = url;
  const signal = AbortSignal.timeout(12_000);
  for (let i=0; i<3; i++) {
    const res = await fetcher(next, { redirect: "manual", signal, headers: { Accept: "text/html", "User-Agent": "KoShiYamBrochures/1.0 (+https://koshiyam.app/broshuri)" } });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) throw new Error("Missing redirect location");
      const dest = new URL(location, next);
      if (!issueKey || issueLink(dest.href)?.key !== issueKey) throw new Error("Redirected to another page");
      next = dest.href; continue;
    }
    if (!res.ok || !/text\/html/i.test(res.headers.get("content-type") || "") ||
        Number(res.headers.get("content-length") || "0") > maxBytes || !res.body) {
      await res.body?.cancel(); throw new Error("Unavailable retailer HTML");
    }
    const reader=res.body.getReader(), decoder=new TextDecoder();
    let size=0, html="";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return html+decoder.decode();
        size+=value.length;
        if (size>maxBytes) { await reader.cancel(); throw new Error("Retailer HTML too large"); }
        html+=decoder.decode(value,{stream:true});
      }
    } finally { reader.releaseLock(); }
  }
  throw new Error("Too many redirects");
}

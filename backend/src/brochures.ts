/** Select dated Bulgarian supermarket issues, using text fetched from the issue itself. */
import { issueLink, STORES, type Chain } from "./brochure-sources.js";

export interface BrochureHit { url: string; pageText: string; title?: string; directoryWindow?: Period }
export type Period = { validFrom: string; validTo: string };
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
    const direct = parseValidity(h.pageText);
    if (direct && h.directoryWindow && (direct.validFrom !== h.directoryWindow.validFrom || direct.validTo !== h.directoryWindow.validTo)) continue;
    const window = direct ?? h.directoryWindow;
    if (!window || window.validTo < today) continue;
    const ddmm = (s: string) => s.slice(8)+"."+s.slice(5,7);
    out.set(link.key, { chain: link.chain, url: link.url, ...window,
      title: h.title && h.title.length >= 5 && h.title.length <= 180 ? h.title : "Брошура "+STORES[link.chain].name+": "+ddmm(window.validFrom)+" – "+ddmm(window.validTo) });
  }
  return [...out.values()];
}

export const sofiaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(now);

type Entry = { url: string; key: string; window?: Period };
const plain = (html: string) => html.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/\s+/g," ").trim();
const attr = (tag: string, name: string) => (tag.match(new RegExp("\\s"+name+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')","i"))?.slice(1).find(x=>x!==undefined) || "").replace(/&amp;/gi,"&");

/** Dates may be on the anchor itself (Kaufland), or in a Fantastico card explicitly bound to its
 * data-href. Never attach a date from adjacent cards, navigation, or a full directory's text. */
export function directoryIssues(html: string, directory: string, chain: Chain): Entry[] {
  const links = new Map<string,Entry>(), conflicts = new Set<string>();
  const add = (raw: string, label: string) => {
    if (!raw) return;
    try {
      const link = issueLink(new URL(raw,directory).href);
      if (!link || link.chain !== chain) return;
      const window = parseValidity(label), prior = links.get(link.key);
      if (window && prior?.window && (window.validFrom !== prior.window.validFrom || window.validTo !== prior.window.validTo)) conflicts.add(link.key);
      links.set(link.key,{url:link.url,key:link.key,window:conflicts.has(link.key)?undefined:prior?.window ?? window ?? undefined});
    } catch { /* malformed anchor */ }
  };
  const clean = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
  for (const a of clean.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a\s*>/gi)) add(attr(a[1]!,"href"),plain(a[2]!));
  if (chain === "fantastico") {
    const cards = [...clean.matchAll(/<div\b[^>]*\bclass=["'][^"']*\bbrochure-switch\b[^"']*["'][^>]*>/gi)];
    for (let i=0; i<cards.length; i++) {
      const card=cards[i]!, start=card.index!+card[0].length;
      const section=clean.slice(start,cards[i+1]?.index ?? clean.length);
      const desc=section.match(/<div\b[^>]*\bclass=["'][^"']*\bbrochure-description\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
      if (desc) add(attr(card[0],"data-href"),plain(desc));
    }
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

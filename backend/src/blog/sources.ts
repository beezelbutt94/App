/**
 * Research for the blog agents: web search through TinyFish Search (the same API the store lookup uses), restricted to
 * trusted sites, then a plain-text read of each page. Everything that comes back is untrusted data: it is size-limited,
 * stripped to text and only ever passed to the writer as quoted reference material.
 */
import { z } from "zod";

const SEARCH_URL = "https://api.search.tinyfish.ai";
const MAX_PAGE_BYTES = 1_500_000;
const MAX_TEXT = 9_000;

/** Health, food-safety and standards bodies, universities and extension services. Enough for "know your food". */
const AUTHORITY_SUFFIXES = [".gov", ".gov.uk", ".gov.au", ".gc.ca", ".government.bg", ".europa.eu", ".edu", ".ac.uk", ".who.int", ".fao.org"];
const AUTHORITY_HOSTS = [
  "who.int", "fao.org", "eufic.org", "nhs.uk", "food.gov.uk", "foodstandards.gov.au", "internationaloliveoil.org",
  "mayoclinic.org", "clevelandclinic.org", "hsph.harvard.edu", "nutritionsource.hsph.harvard.edu", "bda.uk.com",
  "eatright.org", "healthychildren.org", "unicef.org", "codexalimentarius.org", "babh.government.bg", "ncpha.government.bg",
  "watermelon.org", "lovefoodhatewaste.com", "wrap.ngo",
];
/** Cooking authorities, allowed for kitchen tricks only (not for food-safety claims). */
const COOKING_HOSTS = [
  "seriouseats.com", "bbcgoodfood.com", "kingarthurbaking.com", "americastestkitchen.com", "thekitchn.com",
  "jamieoliver.com", "bonappetit.com", "epicurious.com", "foodnetwork.co.uk", "taste.com.au",
];

export type ResearchSection = "food" | "tricks";

export function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const within = (host: string, domain: string) => host === domain || host.endsWith("." + domain);

export function isTrusted(url: string, section: ResearchSection): boolean {
  const host = hostOf(url);
  if (!host) return false;
  if (AUTHORITY_SUFFIXES.some((s) => host.endsWith(s))) return true;
  if (AUTHORITY_HOSTS.some((d) => within(host, d))) return true;
  return section === "tricks" && COOKING_HOSTS.some((d) => within(host, d));
}

export interface SearchHit { url: string; title: string; snippet: string }
export interface Source { url: string; title: string; publisher: string; snippet: string; text: string }

const SearchResponse = z.object({
  results: z.array(z.object({
    url: z.string().max(2048), title: z.string().max(500).optional(), snippet: z.string().max(4000).optional(),
    site_name: z.string().max(200).optional(),
  })).max(100).default([]),
});

export async function search(query: string, key: string, fetcher: typeof fetch = fetch): Promise<SearchHit[]> {
  const res = await fetcher(`${SEARCH_URL}?query=${encodeURIComponent(query)}`, {
    headers: { "X-API-Key": key }, signal: AbortSignal.timeout(15_000), redirect: "error",
  });
  if (!res.ok) throw new Error(`search failed (${res.status})`);
  const raw = await res.text();
  if (raw.length > 300_000) throw new Error("search response too large");
  return SearchResponse.parse(JSON.parse(raw)).results
    .filter((r) => hostOf(r.url))
    .map((r) => ({ url: r.url, title: (r.title ?? "").trim().slice(0, 200), snippet: (r.snippet ?? "").trim().slice(0, 600) }));
}

/** Readable text of an HTML page: scripts, styles, navigation and markup removed, entities decoded, whitespace folded. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n) % 0x110000))
    .replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

export async function readPage(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  const res = await fetcher(url, {
    headers: { "User-Agent": "KoShiYamBlogResearch/1.0 (+https://koshiyam.app/blog)", Accept: "text/html,text/plain" },
    signal: AbortSignal.timeout(15_000), redirect: "follow",
  });
  if (!res.ok) throw new Error(`page ${res.status}`);
  // A redirect may not leave the trusted host set.
  if (res.url && hostOf(res.url) !== hostOf(url)) throw new Error("redirected to another site");
  const type = res.headers.get("content-type") ?? "";
  if (!/text\/html|text\/plain/.test(type)) throw new Error(`not a web page (${type.slice(0, 40)})`);
  const body = await res.text();
  if (body.length > MAX_PAGE_BYTES) throw new Error("page too large");
  return htmlToText(body).slice(0, MAX_TEXT);
}

const publisherOf = (url: string) => (hostOf(url) ?? url).replace(/^(ask|fsis-prod)\./, "");

/**
 * Up to `max` trusted sources for a topic: searches each phrasing, keeps trusted hits (one per page), reads them.
 * A page that cannot be read still counts with its search snippet, so a site that blocks robots is not lost.
 */
export async function research(queries: string[], section: ResearchSection, key: string, max = 4,
  fetcher: typeof fetch = fetch): Promise<Source[]> {
  const hits: SearchHit[] = [];
  for (const q of queries.slice(0, 3)) {
    try {
      for (const h of await search(q, key, fetcher)) if (isTrusted(h.url, section) && !hits.some((x) => x.url === h.url)) hits.push(h);
    } catch (err) {
      console.warn(`search skipped: ${(err as Error).message}`);
    }
    if (hits.length >= max * 2) break;
  }
  // Prefer different sites over several pages of one site.
  const picked: SearchHit[] = [];
  for (const h of hits) if (picked.length < max && !picked.some((p) => hostOf(p.url) === hostOf(h.url))) picked.push(h);
  for (const h of hits) if (picked.length < max && !picked.includes(h)) picked.push(h);
  const out: Source[] = [];
  for (const h of picked) {
    let text = "";
    try {
      text = await readPage(h.url, fetcher);
    } catch (err) {
      console.warn(`read skipped for ${hostOf(h.url)}: ${(err as Error).message}`);
    }
    if (!text && !h.snippet) continue;
    out.push({ url: h.url, title: h.title || publisherOf(h.url), publisher: publisherOf(h.url), snippet: h.snippet, text });
  }
  return out;
}

/**
 * "Check online": finds a product on the user's chains' own websites through TinyFish Search (free, no browser),
 * so a shopper can see the chain's current listing and price for an item on the list. Results are limited to the
 * chains' main sites, and the price is read from the result's snippet when it shows one.
 */
import { HttpError } from "./http.js";

export const CHAIN_HOSTS: Record<string, string> = {
  lidl: "lidl.bg",
  kaufland: "kaufland.bg",
  billa: "billa.bg",
  fantastico: "fantastico.bg",
  tmarket: "tmarket.bg",
  cba: "cba.bg",
  metro: "metro.bg",
};

const SEARCH_URL = "https://api.search.tinyfish.ai";
const LEV_PER_EUR = 1.95583;
const MAX_RESULTS = 8;

export interface RawSearchResult { url?: string; title?: string; snippet?: string; site_name?: string }
export interface OnlineResult { chain: string; title: string; url: string; snippet: string; price_eur: number | null }

export function buildQuery(query: string, chains: string[]): string {
  const sites = chains.map((c) => CHAIN_HOSTS[c]).filter(Boolean).map((h) => `site:${h}`);
  return sites.length ? `${query} ${sites.join(" OR ")}` : query;
}

/** The first price in a snippet, in euro ("1.69 €", "2,29 €", "3,99 лв."); null when there is none. */
export function priceFrom(snippet: string): number | null {
  const eur = snippet.match(/(\d{1,3}(?:[.,]\d{2}))\s*(?:€|EUR|евро)/i);
  if (eur) return Number(eur[1]!.replace(",", "."));
  const lev = snippet.match(/(\d{1,3}(?:[.,]\d{2}))\s*(?:лв|BGN)/i);
  return lev ? Math.round((Number(lev[1]!.replace(",", ".")) / LEV_PER_EUR) * 100) / 100 : null;
}

function chainOf(url: string, chains: string[]): string | null {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  // Main sites only: recipe and voucher subdomains (gotvi.lidl.bg, vaucheri.kaufland.bg) are not shops.
  return chains.find((c) => host === CHAIN_HOSTS[c] || host === `www.${CHAIN_HOSTS[c]}`) ?? null;
}

/** Shop pages of the given chains, those with a price first, without duplicates. */
export function pickResults(raw: RawSearchResult[], chains: string[]): OnlineResult[] {
  const seen = new Set<string>();
  const out: OnlineResult[] = [];
  for (const r of raw) {
    if (!r.url || seen.has(r.url)) continue;
    const chain = chainOf(r.url, chains);
    if (!chain) continue;
    seen.add(r.url);
    const snippet = (r.snippet ?? "").trim();
    out.push({ chain, title: (r.title ?? "").trim() || r.url, url: r.url, snippet, price_eur: priceFrom(snippet) });
  }
  return out.sort((a, b) => Number(b.price_eur !== null) - Number(a.price_eur !== null)).slice(0, MAX_RESULTS);
}

export async function searchOnline(query: string, chains: string[], fetcher: typeof fetch = fetch): Promise<OnlineResult[]> {
  const key = process.env.TINYFISH_API_KEY?.trim();
  if (!key) throw new HttpError(503, "search_unavailable", "Online search is not configured");
  const known = chains.filter((c) => CHAIN_HOSTS[c]);
  if (!known.length) return [];
  const url = `${SEARCH_URL}?query=${encodeURIComponent(buildQuery(query, known))}`;
  let response: Response;
  try {
    response = await fetcher(url, { headers: { "X-API-Key": key }, signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new HttpError(503, "search_unavailable", "Online search did not answer in time");
  }
  if (!response.ok) throw new HttpError(503, "search_unavailable", `Online search failed (${response.status})`);
  const data = (await response.json()) as { results?: RawSearchResult[] };
  return pickResults(data.results ?? [], known);
}

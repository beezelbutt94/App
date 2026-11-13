/**
 * Weekly store brochures for the Brochures tab (koshiyam.app/broshuri). A scheduled agent searches the web (TinyFish
 * Search) for each chain's brochure page on the chain's OWN website, reads the validity window ("13.11 - 19.11.2026"),
 * and keeps the list current: new brochures are added, expired ones archived. Only official chain sites are used:
 * third-party aggregators are not copied. The tab shows the link to the chain's page; nothing is republished.
 */
import { CHAIN_HOSTS } from "./onlineSearch.js";

export const CHAIN_NAMES: Record<string, string> = {
  lidl: "Lidl", kaufland: "Kaufland", billa: "BILLA", fantastico: "Фантастико", tmarket: "T Market", cba: "CBA", metro: "METRO",
};

export interface BrochureHit { url: string; title: string; snippet: string }
export interface Brochure { chain: string; url: string; title: string; validFrom: string; validTo: string }

const BROCHURE_WORD = /брошур|broshur|brochure|katalog|каталог|leaflet|flyer|predlozheni|предложения|oferti|оферти|promoc|промоц/i;
const BROCHURE_PAGE = /брошур|broshur|brochure|katalog|каталог|special-offers/i;

/** The chain whose official site a link belongs to (main site or a subdomain of it), or null. */
export function chainOfUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const host = u.hostname.toLowerCase();
    return Object.entries(CHAIN_HOSTS).find(([, h]) => host === h || host.endsWith("." + h))?.[0] ?? null;
  } catch {
    return null;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/**
 * The validity window in a brochure title or text: "13.11 - 19.11.2026", "от 13.11. до 19.11.", "13.11.2026 – 19.11.2026".
 * The year comes from the end date, else from `today`; a window may cross New Year. Windows longer than 45 days are
 * rejected (that is a catalogue for the season, not a weekly brochure, or a misread).
 */
export function parseValidity(text: string, today: string): { validFrom: string; validTo: string } | null {
  const re = /(\d{1,2})\.(\d{1,2})\.?(?:(\d{4})\s*(?:г\.?)?)?\s*(?:-|–|—|до)\s*(\d{1,2})\.(\d{1,2})\.?(?:(\d{4}))?/g;
  const year = Number(today.slice(0, 4));
  for (const m of text.matchAll(re)) {
    const [d1, m1, d2, m2] = [m[1], m[2], m[4], m[5]].map(Number) as [number, number, number, number];
    const y2 = m[6] ? Number(m[6]) : m[3] ? Number(m[3]) : year;
    const y1 = m[3] ? Number(m[3]) : m1 > m2 ? y2 - 1 : y2;
    const from = iso(y1, m1, d1), to = iso(y2, m2, d2);
    if (!from || !to || to < from) continue;
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days > 45) continue;
    return { validFrom: from, validTo: to };
  }
  return null;
}

/** Current or upcoming brochures among search hits: official chain site, brochure page, readable window not yet over. */
export function pickBrochures(hits: BrochureHit[], chain: string, today: string): Brochure[] {
  const out: Brochure[] = [];
  for (const h of hits) {
    // The word is often only in the snippet (a home page announcing "брошури и оферти, валидно от … до …").
    if (chainOfUrl(h.url) !== chain || !BROCHURE_WORD.test(`${h.url} ${h.title} ${h.snippet}`)) continue;
    const window = parseValidity(`${h.title} ${h.snippet}`, today);
    if (!window || window.validTo < today) continue;
    if (out.some((b) => b.url === h.url && b.validFrom === window.validFrom)) continue;
    const name = CHAIN_NAMES[chain] ?? chain;
    out.push({ chain, url: h.url, ...window,
      title: `Брошура ${name}: ${window.validFrom.slice(8)}.${window.validFrom.slice(5, 7)} – ${window.validTo.slice(8)}.${window.validTo.slice(5, 7)}` });
  }
  return out.slice(0, 4);
}

/** Monday to Sunday of the week that contains `today` (YYYY-MM-DD). */
export function currentWeek(today: string): { validFrom: string; validTo: string } {
  const d = new Date(`${today}T00:00:00Z`);
  const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000);
  const sunday = new Date(monday.getTime() + 6 * 86_400_000);
  return { validFrom: monday.toISOString().slice(0, 10), validTo: sunday.toISOString().slice(0, 10) };
}

/**
 * The chain's own brochure page as this week's brochure when no dated brochure was found: chains keep one address that
 * always shows the current issue. Listed for Monday to Sunday and archived when the week ends.
 */
export function weeklyBrochurePage(hits: BrochureHit[], chain: string, today: string): Brochure | null {
  const page = hits.find((h) => chainOfUrl(h.url) === chain && BROCHURE_PAGE.test(`${h.url} ${h.title}`));
  if (!page) return null;
  const week = currentWeek(today);
  return { chain, url: page.url, ...week, title: `Брошура ${CHAIN_NAMES[chain] ?? chain}: текущата седмица` };
}

export const sofiaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(now);

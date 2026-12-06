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

/** Days between `today` and a window: 0 when the window contains it. */
const distanceDays = (today: string, from: string, to: string) =>
  today < from ? (Date.parse(from) - Date.parse(today)) / 86_400_000
    : today > to ? (Date.parse(today) - Date.parse(to)) / 86_400_000 : 0;

/** The years of a window's two ends: as written where the text gives them; otherwise the placement nearest `today`. */
function windowYears(m1: number, m2: number, start: number | null, end: number | null, today: string): [number, number] {
  const crosses = m1 > m2; // "29.12 - 04.01" ends in the next year
  if (start !== null && end !== null) return [start, end];
  if (end !== null) return [crosses ? end - 1 : end, end];
  if (start !== null) return [start, crosses ? start + 1 : start];
  // No year at all: read on 30 Dec, "29.12 - 04.01" is this December to next January; read on 2 Jan, it is last
  // December to this January, and "22.12 - 28.12" is last December (expired), not next December.
  const year = Number(today.slice(0, 4));
  let best: [number, number] = [year, crosses ? year + 1 : year];
  let bestDistance = Infinity;
  for (const base of [year - 1, year, year + 1]) {
    const years: [number, number] = [base, crosses ? base + 1 : base];
    const from = `${years[0]}-${pad(m1)}-01`, to = `${years[1]}-${pad(m2)}-28`;
    const distance = distanceDays(today, from, to);
    if (distance < bestDistance) [best, bestDistance] = [years, distance];
  }
  return best;
}

/**
 * The validity window in a brochure title or text: "13.11 - 19.11.2026", "от 13.11. до 19.11.", "13.11.2026 – 19.11.2026".
 * Years come from the text where it gives them, else from `today` (nearest placement); a window may cross New Year.
 * Windows longer than 45 days are rejected (that is a catalogue for the season, not a weekly brochure, or a misread).
 */
export function parseValidity(text: string, today: string): { validFrom: string; validTo: string } | null {
  const re = /(\d{1,2})\.(\d{1,2})\.?(?:(\d{4})\s*(?:г\.?)?)?\s*(?:-|–|—|до)\s*(\d{1,2})\.(\d{1,2})\.?(?:(\d{4}))?/g;
  for (const m of text.matchAll(re)) {
    const [d1, m1, d2, m2] = [m[1], m[2], m[4], m[5]].map(Number) as [number, number, number, number];
    const [y1, y2] = windowYears(m1, m2, m[3] ? Number(m[3]) : null, m[6] ? Number(m[6]) : null, today);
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

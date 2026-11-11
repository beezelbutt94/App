/**
 * When each shop's brochure changes. Pure date logic over published brochures (media_library rows), so the
 * Brochures page and the ingestion scheduler agree on one rule:
 *   - a brochure that has not started yet is next looked at on its first day;
 *   - a running brochure is next looked at the day after its last day, when the shop's new one is expected;
 *   - a brochure with no end date, or a shop with nothing current, is looked at every day.
 * Dates are calendar days in Europe/Sofia, written YYYY-MM-DD. Prices themselves are refreshed daily by the scrapers.
 */
export type Brochure = {
  id: string; title: string; description?: string | null; source_label: string; source_url: string;
  valid_from: string | null; valid_to: string | null;
};
export type BrochureState = "upcoming" | "active" | "ending" | "expired";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const valid = (d: string | null | undefined): d is string => typeof d === "string" && DAY.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z"));

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

/** "ending" is a running brochure in its last two days: the moment to finish this week's shopping. */
export function brochureState(b: Pick<Brochure, "valid_from" | "valid_to">, today: string): BrochureState {
  if (valid(b.valid_from) && b.valid_from > today) return "upcoming";
  if (valid(b.valid_to) && b.valid_to < today) return "expired";
  if (valid(b.valid_to) && daysBetween(today, b.valid_to) <= 1) return "ending";
  return "active";
}

/** The next day this brochure needs attention; never earlier than today. */
export function nextCheck(b: Pick<Brochure, "valid_from" | "valid_to">, today: string): string {
  const state = brochureState(b, today);
  if (state === "upcoming") return b.valid_from!;
  if (state === "expired" || !valid(b.valid_to)) return today;
  return addDays(b.valid_to, 1);
}

export type ShopSchedule = {
  shop: string;
  brochures: Array<Brochure & { state: BrochureState }>;
  /** The earliest day something changes for this shop. */
  nextCheck: string;
  /** True when the shop has nothing running today, so a new brochure is already due. */
  due: boolean;
};

/** One schedule per shop, shops with a due refresh first, then by the nearest change. Expired brochures are dropped. */
export function refreshPlan(brochures: readonly Brochure[], today: string): ShopSchedule[] {
  const byShop = new Map<string, ShopSchedule["brochures"]>();
  for (const b of brochures) {
    const state = brochureState(b, today);
    if (state === "expired") continue;
    const shop = b.source_label.trim() || "Друг източник";
    byShop.set(shop, [...(byShop.get(shop) ?? []), { ...b, state }]);
  }
  return [...byShop].map(([shop, list]) => {
    const running = list.some((b) => b.state === "active" || b.state === "ending");
    const sorted = [...list].sort((a, b) => (a.valid_from ?? "").localeCompare(b.valid_from ?? "") || a.title.localeCompare(b.title, "bg"));
    const next = sorted.map((b) => nextCheck(b, today)).sort()[0] ?? today;
    return { shop, brochures: sorted, nextCheck: running ? next : today, due: !running };
  }).sort((a, b) => Number(b.due) - Number(a.due) || a.nextCheck.localeCompare(b.nextCheck) || a.shop.localeCompare(b.shop, "bg"));
}

/** "12.11" style day for Bulgarian copy. */
export const shortDay = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

import { rejectedIdentity } from "./retailIdentity.js";
import { ALLERGEN_KEYWORDS, effectiveAllergies } from "./safety.js";
import type { Offer, Preferences } from "./types.js";

/** Only a reviewed declaration for this exact Bulgarian retail pack can enter this server-owned registry. */
export interface PackLabel {
  productId: string;
  ingredientId: string;
  chain: string;
  packName: string;
  packSize: number;
  sourceUrl: string;
  reviewedOn: string;
  expiresOn: string;
  /** Both questions must be answered for each of the 14 codes. Silence about traces is unknown. */
  allergens: Readonly<Record<string, { ingredient: "present" | "absent" | "unknown"; traces: "possible" | "ruled_out" | "unknown" }>>;
}

// Production currently has prices and ingredient-level declarations only. Never seed this with test reviews.
export const REVIEWED_PACK_LABELS: readonly PackLabel[] = Object.freeze([]);
const CODES = Object.keys(ALLERGEN_KEYWORDS);
const retailSites: Readonly<Record<string, readonly string[]>> = {
  lidl: ["lidl.bg"], kaufland: ["kaufland.bg"], billa: ["billa.bg"], metro: ["metro.bg"],
  tmarket: ["tmarket.bg", "tmarketonline.bg"], fantastico: ["fantastico.bg"], cba: ["cba.bg"],
};
function labelSource(chain: string, value: string): boolean {
  try {
    const sites = retailSites[chain], u = new URL(value);
    return Array.isArray(sites) && u.protocol === "https:" && !u.username && !u.password && !u.port &&
      sites.some(site => u.hostname === site || u.hostname === `www.${site}`) && u.pathname.length > 1;
  } catch { return false; }
}
const validDay = (s: string) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

export function packLabelCovers(offer: Pick<Offer, "productId" | "ingredientId" | "chain" | "name" | "packSize" | "source" | "soldByWeight" | "storeId">,
  allergies: readonly string[], today: string, through: string, reviews: readonly PackLabel[] = REVIEWED_PACK_LABELS): boolean {
  if (!allergies.length) return true;
  if (!offer.storeId || !offer.productId || rejectedIdentity(offer.ingredientId, offer.name, offer.productId) || !Number.isFinite(offer.packSize) || offer.packSize <= 0 ||
    offer.soldByWeight !== false || !["kzp_open_data", "scraper"].includes(offer.source) ||
    !validDay(today) || !validDay(through) || through < today || allergies.some(a => !CODES.includes(a))) return false;
  const matches = reviews.filter(r => r.productId === offer.productId && r.chain === offer.chain);
  if (matches.length !== 1) return false;
  const r = matches[0]!;
  if (r.ingredientId !== offer.ingredientId || r.packName !== offer.name || r.packSize !== offer.packSize ||
    !labelSource(r.chain, r.sourceUrl) || !validDay(r.reviewedOn) || !validDay(r.expiresOn) ||
    r.reviewedOn > today || r.expiresOn < through || Date.parse(r.expiresOn) - Date.parse(r.reviewedOn) > 90 * 86400000 ||
    !r.allergens || Object.keys(r.allergens).length !== CODES.length) return false;
  return CODES.every(c => {
    const v = r.allergens[c];
    return v && (v.ingredient === "present" || v.ingredient === "absent") &&
      (v.traces === "possible" || v.traces === "ruled_out") &&
      (!allergies.includes(c) || (v.ingredient === "absent" && v.traces === "ruled_out"));
  });
}

export const pendingLabelCode = "unverified_product_labels";
export function pendingLabelMessage(prefs: Pick<Preferences, "locale">): string {
  return prefs.locale === "bg"
    ? "За избраните магазини няма достатъчно проверени етикети за съставки и възможни следи от посочените алергени. Запазете ограниченията и опитайте отново след обновяване на данните. Този отказ не използва меню или смяна."
    : "There are not enough verified pack labels for ingredients and possible traces of your declared allergens at the selected stores. Keep your restrictions and try again after the label data is updated. This refusal does not use a menu or swap.";
}
export const needsPackLabels = (prefs: Preferences) => effectiveAllergies(prefs).length > 0;

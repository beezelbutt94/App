/**
 * Display-only review heuristics, not a food-safety verdict or a data correction.
 * The backend remains authoritative for quantities and costs.
 */
import { purchaseWarning, reviewSource } from "./savedPurchases";
export type GroceryQuantity = {
  price_source?: string;
  display_name: string;
  quantity_needed: number;
  unit: string;
  packs: number;
};

export function quantityReview(item: GroceryQuantity): string | null {
  if (item.price_source === reviewSource) return purchaseWarning;
  const n = Number(item.quantity_needed);
  const packs = Number(item.packs);
  if (!Number.isFinite(n) || n < 0 || !Number.isFinite(packs) || packs < 0) {
    return "Невалидно количество или брой опаковки — провери данните.";
  }
  if (packs > 24) return "Необичайно много опаковки — провери списъка.";
  const unit = String(item.unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  const massInKg = ["кг", "kg", "kilogram", "kilograms"].includes(unit)
    ? n : ["г", "g", "гр", "gram", "grams"].includes(unit) ? n / 1000 : null;
  // Historical catalogue rows may describe fixed wholesale sacks. Warn instead of silently
  // rewriting a saved purchase; approximate (~10KG) weighted goods are not fixed sacks.
  const fixedPack = /^\s*(\d+(?:[.,]\d+)?)\s*(?:кг|kg)(?=[^a-zа-я]|$)/iu
    .exec(String(item.display_name ?? ""));
  if (massInKg !== null && fixedPack && packs >= 1) {
    const packKg = Number(fixedPack[1]!.replace(",", "."));
    if (packKg >= 5 && packKg * packs > Math.max(massInKg, 0) * 3) {
      return "Непропорционално голяма разфасовка спрямо необходимото количество — провери продукта.";
    }
  }
  if (massInKg !== null && massInKg > 10) {
    return "Над 10 кг от един продукт — провери нуждите на домакинството.";
  }
  const count = ["бр", "брой", "броя", "pcs", "pc", "pieces", "piece", "count", "ед"].includes(unit);
  if (count && n >= 48) {
    return "48 или повече броя — провери дали количеството е реалистично.";
  }
  const volumeInL = ["л", "l", "liter", "litre", "литър", "литра"].includes(unit)
    ? n : ["мл", "ml"].includes(unit) ? n / 1000 : null;
  if (volumeInL !== null && volumeInL > 20) {
    return "Над 20 литра — провери количеството.";
  }
  return null;
}

export type GroceryFilter = { query: string; remainingOnly: boolean; reviewOnly: boolean };

/** Deterministic projection: filtering must never mutate source rows or purchased state. */
export function filterGroceryItems<T extends GroceryQuantity & { checked: boolean }>(
  items: readonly T[], filter: GroceryFilter
): T[] {
  const search = filter.query.trim().toLocaleLowerCase("bg");
  return items.filter(item =>
    (!filter.remainingOnly || !item.checked || item.price_source === reviewSource) &&
    (!filter.reviewOnly || quantityReview(item) !== null) &&
    item.display_name.toLocaleLowerCase("bg").includes(search)
  );
}

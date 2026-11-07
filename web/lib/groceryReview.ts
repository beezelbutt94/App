/**
 * Display-only review heuristics, not a food-safety verdict or a data correction.
 * The backend remains authoritative for quantities and costs.
 */
export type GroceryQuantity = {
  display_name: string;
  quantity_needed: number;
  unit: string;
  packs: number;
};

export function quantityReview(item: GroceryQuantity): string | null {
  const n = Number(item.quantity_needed);
  const packs = Number(item.packs);
  if (!Number.isFinite(n) || n < 0 || !Number.isFinite(packs) || packs < 0) {
    return "Невалидно количество или брой опаковки — провери данните.";
  }
  if (packs > 24) return "Необичайно много опаковки — провери списъка.";
  const unit = String(item.unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  const massInKg = ["кг", "kg", "kilogram", "kilograms"].includes(unit)
    ? n : ["г", "g", "гр", "gram", "grams"].includes(unit) ? n / 1000 : null;
  if (massInKg !== null && massInKg > 10) {
    return "Над 10 кг от един продукт — провери нуждите на домакинството.";
  }
  const count = ["бр", "брой", "броя", "pcs", "pc", "pieces", "piece", "count", "ед"].includes(unit);
  if (count && !Number.isInteger(n)) {
    return "Цял брой е необходим за продукт, продаван на брой — провери количеството.";
  }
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
    (!filter.remainingOnly || !item.checked) &&
    (!filter.reviewOnly || quantityReview(item) !== null) &&
    item.display_name.toLocaleLowerCase("bg").includes(search)
  );
}

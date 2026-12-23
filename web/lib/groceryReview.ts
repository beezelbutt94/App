/**
 * Display-only review hints for the list, not a food-safety verdict or a data correction.
 * The planner remains authoritative for the amounts.
 */
import type { ListItem } from "./ingredientList";

export type ListAmount = Pick<ListItem, "quantity_needed" | "unit">;

/** A line whose amount looks implausible for a household gets a "check this" note. */
export function quantityReview(item: ListAmount): string | null {
  const n = Number(item.quantity_needed);
  if (!Number.isFinite(n) || n < 0) return "Невалидно количество — провери данните.";
  const unit = String(item.unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  const kilograms = ["кг", "kg"].includes(unit) ? n : ["г", "g", "гр"].includes(unit) ? n / 1000 : null;
  if (kilograms !== null && kilograms > 10) return "Над 10 кг от един продукт — провери нуждите на домакинството.";
  if (["бр", "брой", "броя", "pc", "pcs"].includes(unit) && n >= 48) return "48 или повече броя — провери дали количеството е реалистично.";
  const litres = ["л", "l"].includes(unit) ? n : ["мл", "ml"].includes(unit) ? n / 1000 : null;
  if (litres !== null && litres > 20) return "Над 20 литра — провери количеството.";
  return null;
}

export type GroceryFilter = { query: string; remainingOnly: boolean; reviewOnly: boolean };

/** Deterministic projection: filtering must never mutate source rows or purchased state. */
export function filterGroceryItems<T extends ListAmount & Pick<ListItem, "name" | "checked">>(
  items: readonly T[], filter: GroceryFilter
): T[] {
  const search = filter.query.trim().toLocaleLowerCase("bg");
  return items.filter(item =>
    (!filter.remainingOnly || !item.checked) &&
    (!filter.reviewOnly || quantityReview(item) !== null) &&
    item.name.toLocaleLowerCase("bg").includes(search)
  );
}

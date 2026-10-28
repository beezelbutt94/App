import type { UnitPrice } from "./grocery.js";
import type { Ingredient, Preferences } from "./types.js";

/**
 * The "check your pantry" staples this household already has. Only shelf-stable ingredients count, so fresh
 * food is always bought for the week it is eaten.
 */
export function atHome(prefs: Pick<Preferences, "pantry">, ingredients: Map<string, Ingredient>): Set<string> {
  return new Set((prefs.pantry ?? []).filter((id) => ingredients.get(id)?.perishability === "stable"));
}

/**
 * The Chef's price table with pantry staples at 0 EUR, so menus use what is already at home. Budget feasibility
 * keeps the real prices: a bag of rice at home is not an endless supply.
 */
export function withPantry(prices: Map<string, UnitPrice>, home: Set<string>): Map<string, UnitPrice> {
  const result = new Map(prices);
  for (const id of home) result.set(id, { perUnit: 0, promo: false, estimated: false, atHome: true });
  return result;
}

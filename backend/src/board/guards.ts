import type { Ingredient } from "../domain/types.js";

/** Conservative carbohydrate-source exclusions, not measured GI values or a diabetes prescription. */
export const STRICT_CARB_IDS = new Set(["sugar", "honey", "bread_white", "bread_wholegrain", "pasta", "rice",
  "flour", "filo_pastry", "cornmeal", "wheat_semolina", "potatoes", "bulgur", "oats", "bananas"]);

/** Fresh food that does not keep is planned for the first two days after shopping, whatever the catalogue says. */
export function shortLifeIngredients(ingredients: Map<string, Ingredient>): Map<string, Ingredient> {
  return new Map([...ingredients].map(([id, i]) => [id, i.perishability === "high"
    ? { ...i, shelfLifeDays: Math.min(i.shelfLifeDays, 2) } : i]));
}

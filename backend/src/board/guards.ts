import { computeNeeds } from "../domain/grocery.js";
import { householdPortions } from "../domain/household.js";
import type { Ingredient, PlanDraft, Preferences, Recipe } from "../domain/types.js";

/** Conservative carbohydrate-source exclusions, not measured GI values or a diabetes prescription. */
export const STRICT_CARB_IDS = new Set(["sugar", "honey", "bread_white", "bread_wholegrain", "pasta", "rice",
  "flour", "filo_pastry", "cornmeal", "wheat_semolina", "potatoes", "bulgur", "oats", "bananas"]);

export function scrapsProblems(recipe: Recipe, cartIds: Set<string>): string[] {
  return [...new Set([...recipe.ingredients, ...(recipe.addOns ?? []).flatMap((a) => a.ingredients)]
    .filter((i) => !cartIds.has(i.ingredientId)).map((i) => `Scraps mode cannot add ${i.ingredientId} to the existing cart.`))];
}

/** Quantity ceiling for the entire revised plan, including group add-ons. */
export function cartQuantityProblems(plan: PlanDraft, ingredients: Map<string, Ingredient>, prefs: Preferences,
  available: Map<string, number>, pantry: Set<string>, portions = householdPortions(prefs)): string[] {
  const needs = computeNeeds(plan, ingredients, portions);
  return needs.filter((n) => !pantry.has(n.ingredientId) && n.quantity > (available.get(`${n.trip}:${n.ingredientId}`) ?? 0) + 0.0001)
    .map((n) => `Scraps mode has insufficient already-assigned ${n.ingredientId} for trip ${n.trip + 1}; no extra purchase is allowed.`);
}

/** Existing short-life catalogue references; a sale end date is deliberately NOT treated as food expiry. */
export function shortLifeIngredients(ingredients: Map<string, Ingredient>): Map<string, Ingredient> {
  return new Map([...ingredients].map(([id, i]) => [id, i.perishability === "high"
    ? { ...i, shelfLifeDays: Math.min(i.shelfLifeDays, 2) } : i]));
}

export function assertSelectedStores(selected: string[], resolved: { id: string }[]): void {
  if (selected.length && (new Set(resolved.map((s) => s.id)).size !== new Set(selected).size ||
    resolved.some((s) => !selected.includes(s.id)))) throw new Error("Some selected stores could not be resolved uniquely");
}

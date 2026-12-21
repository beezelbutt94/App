import { computeNeeds, listQuantity, SAME_AMOUNT, type IngredientList } from "./grocery.js";
import type { Ingredient, PlanDraft } from "./types.js";

/** A list line as the audit reads it. After a swap the saved list mixes lines that were kept with new ones. */
export interface CoveringLine { ingredientId: string; trip: number; quantityNeeded: number }

/**
 * A last, read-only integrity gate for complete plans before persistence: every dish exists, every ingredient is
 * known and measured, the ingredient list covers what the dishes need, and nothing on it spoils before it is used.
 */
export function auditListCoverage(
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
  householdPortions: number,
  list: { lines: CoveringLine[]; late: IngredientList["late"] },
): string[] {
  const problems: string[] = [];
  if (!Number.isFinite(householdPortions) || householdPortions <= 0)
    return ["Invalid family portion factor."];
  const recipes = new Map(plan.recipes.map(r => [r.id, r]));
  for (const day of plan.days) for (const meal of day.meals) {
    const recipe = recipes.get(meal.recipeId);
    if (!recipe) {
      problems.push(`Missing recipe ${meal.recipeId} on day ${day.day + 1}.`);
      continue;
    }
    for (const item of [...recipe.ingredients, ...(recipe.addOns ?? []).flatMap(a => a.ingredients)]) {
      if (!ingredients.has(item.ingredientId)) problems.push(`Unknown ingredient ${item.ingredientId} in ${recipe.id}.`);
      if (!Number.isFinite(item.quantityPerPortion) || item.quantityPerPortion <= 0)
        problems.push(`Invalid quantity for ${item.ingredientId} in ${recipe.id}.`);
    }
  }
  if (problems.length) return problems;

  const listed = new Map<string, number>();
  for (const line of list.lines) {
    if (!Number.isFinite(line.quantityNeeded) || line.quantityNeeded <= 0)
      problems.push(`Invalid amount for ${line.ingredientId}.`);
    const key = `${line.ingredientId}:${line.trip}`;
    listed.set(key, (listed.get(key) ?? 0) + line.quantityNeeded);
  }
  for (const need of computeNeeds(plan, ingredients, householdPortions)) {
    const ingredient = ingredients.get(need.ingredientId)!;
    const required = listQuantity(need.quantity, ingredient.baseUnit);
    // The same tolerance as the swap's reconciliation, with room for floating-point error at its edge.
    if (required - (listed.get(`${need.ingredientId}:${need.trip}`) ?? 0) > SAME_AMOUNT + 1e-9)
      problems.push(`The ingredient list does not cover ${required.toFixed(3)} ${ingredient.baseUnit} of ${need.ingredientId} on trip ${need.trip}.`);
  }
  if (list.late.length) problems.push(`Ingredients expire before use: ${list.late.map(l => l.ingredientId).join(", ")}.`);
  return problems;
}

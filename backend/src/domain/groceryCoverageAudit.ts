import { computeNeeds, type GroceryResult } from "./grocery.js";
import type { Ingredient, PlanDraft } from "./types.js";

/**
 * A last, read-only integrity gate for complete plans before persistence.
 * The planner can cost partially filled drafts while searching; do not apply this gate
 * until it has selected all meals and produced the final shopping list.
 */
export function auditSavedGroceryCoverage(
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
  householdPortions: number,
  grocery: GroceryResult,
  atHome: Set<string> = new Set(),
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

  const lines = new Map<string, number>();
  for (const line of grocery.lines) {
    if (!Number.isInteger(line.packs) || line.packs <= 0 || !Number.isFinite(line.offer.packSize) || line.offer.packSize <= 0)
      problems.push(`Invalid packs for ${line.ingredientId}.`);
    if (!Number.isFinite(line.cost) || line.cost < 0)
      problems.push(`Invalid cost for ${line.ingredientId}.`);
    const key = `${line.ingredientId}:${line.trip}`;
    lines.set(key, (lines.get(key) ?? 0) + line.packs * line.offer.packSize);
  }
  for (const need of computeNeeds(plan, ingredients, householdPortions)) {
    if (atHome.has(need.ingredientId)) continue;
    const key = `${need.ingredientId}:${need.trip}`;
    const ingredient = ingredients.get(need.ingredientId)!;
    const required = ingredient.baseUnit === "pc" ? Math.ceil(need.quantity - 1e-9) : need.quantity;
    if ((lines.get(key) ?? 0) + 1e-7 < required)
      problems.push(`Shopping packs for ${need.ingredientId} do not cover ${required.toFixed(3)} ${ingredient.baseUnit} on trip ${need.trip}.`);
  }
  if (grocery.missing.length) problems.push(`Missing offers: ${grocery.missing.join(", ")}.`);
  if (grocery.late.length) problems.push(`Ingredients expire before use: ${grocery.late.map(l => l.ingredientId).join(", ")}.`);
  const sum = Math.round(grocery.lines.reduce((n, l) => n + l.cost, 0) * 100) / 100;
  if (!Number.isFinite(grocery.total) || !Number.isFinite(sum) || Math.abs(grocery.total - sum) > 0.011)
    problems.push("Shopping total does not match summed purchased packs.");
  return problems;
}

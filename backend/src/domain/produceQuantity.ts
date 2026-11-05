import type { PlanDraft } from "./types.js";

/** Practical sanity limits for accidental bulk baskets, not nutritional prescriptions.
 * Quantities here are recipe demand per adult-equivalent portion, before purchasing packs.
 * Deliberately conservative: ordinary weekly vegetable consumption is not blocked.
 */
const WEEKLY_KG_PER_PORTION: Record<string, number> = {
  carrots: 3,
  potatoes: 7,
};
export function excessiveProduceProblems(plan: PlanDraft, householdPortions: number): string[] {
  if (!Number.isFinite(householdPortions) || householdPortions <= 0)
    return ["Invalid household serving count for produce quantities."];
  const recipes = new Map(plan.recipes.map((r) => [r.id, r]));
  const totals = new Map<string, number>();
  for (const day of plan.days) for (const meal of day.meals) {
    const recipe = recipes.get(meal.recipeId);
    if (!recipe) continue;
    for (const part of [
      { ingredients: recipe.ingredients, portions: householdPortions },
      ...(recipe.addOns ?? []).map((side) => ({ ingredients: side.ingredients, portions: side.portions })),
    ]) for (const item of part.ingredients) {
      if (!(item.ingredientId in WEEKLY_KG_PER_PORTION)) continue;
      const kg = item.unit === "g" ? item.quantityPerPortion / 1000
        : item.unit === "kg" ? item.quantityPerPortion : Number.NaN;
      if (!Number.isFinite(kg) || kg < 0 || !Number.isFinite(part.portions) || part.portions < 0)
        return [`Invalid produce quantity for ${item.ingredientId}.`];
      totals.set(item.ingredientId, (totals.get(item.ingredientId) ?? 0) + kg * part.portions);
    }
  }
  const weeks = Math.max(1, plan.days.length) / 7;
  return [...totals].flatMap(([id, total]) => {
    const limit = WEEKLY_KG_PER_PORTION[id]! * householdPortions * weeks;
    return total > limit + 1e-6
      ? [`Menu requires ${total.toFixed(2)} kg of ${id} for ${plan.days.length} days; practical sanity limit is ${limit.toFixed(2)} kg. Replace excessive quantities or repeated dishes.`]
      : [];
  });
}

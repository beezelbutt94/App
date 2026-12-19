import { describe, expect, it } from "vitest";
import { shortLifeIngredients } from "../src/board/guards.js";
import { macroTotalsPerPortion } from "../src/domain/nutrition.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import { BULGARIAN_PROTEIN_RECIPES } from "../src/library/bulgarianProteinRecipes.js";
import { candidates, planFromLibrary } from "../src/library/planner.js";
import { checkFeasibility } from "../src/planner/generate.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

const ids = new Set(BULGARIAN_PROTEIN_RECIPES.map(r => r.id));
const ingredients = shortLifeIngredients(catalog());
// Restrict the fixture to foods used by this family of dishes, with a handful of incumbent keto options.
// No fabricated retailer quote, clinical nutrition claim or assumption that inventory is available nationwide.
const coreFoods = new Set([...BULGARIAN_PROTEIN_RECIPES.flatMap(r => r.ingredients.map(([id]) => id)),
  "eggs", "tomatoes", "peppers", "leeks", "olives", "olive_oil", "carrots"]);
function inputs(allergies: string[] = []) {
  const preferences = prefs({ diet: "keto", adults: 2, children: 0, days: 7, mealsPerDay: 3, budgetEur: 240, allergies });
  const startDate = "2026-12-03";
  const offers = { byIngredient: catalogOffers(id => coreFoods.has(id)), staleChains: [] };
  const { prices, allowed } = checkFeasibility({ prefs: preferences, ingredients, startDate, offers, stores: [] });
  return { prefs: preferences, ingredients, prices, startDate, offersByIngredient: offers.byIngredient,
    allowedIds: new Set(allowed.map(i => i.id)) };
}

describe("source-backed breakfasts and mains under a carbohydrate constraint", () => {
  it("reaches the actual scaled menu with two distinct egg-free breakfasts and four main dishes", () => {
    const input = inputs();
    const seen = new Set<string>();
    for (const type of ["breakfast", "lunch", "dinner"] as const) {
      const pool = candidates(input, type).filter(c => ids.has(c.lib.id));
      for (const c of pool) {
        expect(c.recipe.culinarySourceId).toBe(c.lib.id);
        expect(c.lib.retailLabelReview).toBe("pending");
        expect(macroTotalsPerPortion(c.recipe, ingredients)!.carbs_g, c.lib.id).toBeLessThan(20);
        seen.add(c.lib.id);
      }
      if (type === "breakfast") {
        expect(pool).toHaveLength(2);
        expect(pool.every(c => c.recipe.ingredients.every(x => !ingredients.get(x.ingredientId)!.allergens.includes("eggs")))).toBe(true);
      }
      if (type === "dinner") expect(pool).toHaveLength(4);
      expect(candidates(inputs(["eggs"]), type).some(c => ids.has(c.lib.id))).toBe(false);
    }
    expect(seen).toEqual(ids);
  });

  it("meets the existing daily cap after portion scaling for seven days with restricted store coverage", () => {
    const input = inputs();
    const result = planFromLibrary(input, "reported-family");
    if (!result.ok) throw new Error(result.problems.join(" / "));
    expect(validatePlanSafety(result.plan, ingredients, input.allowedIds, input.prefs)).toEqual([]);
    expect(result.grocery.total).toBeLessThanOrEqual(input.prefs.budgetEur);
    expect(result.grocery.missing).toEqual([]);
    expect(result.grocery.late).toEqual([]);
    const recipes = new Map(result.plan.recipes.map(r => [r.id, r]));
    expect(result.plan.days).toHaveLength(7);
    for (const day of result.plan.days) {
      expect(day.meals).toHaveLength(3);
      const total = day.meals.reduce((sum, m) => sum + macroTotalsPerPortion(recipes.get(m.recipeId)!, ingredients)!.carbs_g, 0);
      expect(total, `day ${day.day + 1}`).toBeLessThanOrEqual(50);
    }
  });
});

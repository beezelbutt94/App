import { describe, expect, it } from "vitest";
import { eggQuantityProblems, maxEggsForDays, recipeEggsPerPortion } from "../src/domain/planningQuality.js";
import type { PlanDraft, Recipe } from "../src/domain/types.js";

const recipe = (id: string, eggs: number, extra: Recipe["addOns"] = []): Recipe => ({
  id, name: id, mealType: "breakfast", ingredients: eggs
    ? [{ ingredientId: "eggs", quantityPerPortion: eggs, unit: "pc" }]
    : [{ ingredientId: "oats", quantityPerPortion: 80, unit: "g" }],
  steps: ["Cook thoroughly"], prepMinutes: 10, kcalPerPortion: 300,
  difficulty: "novice", cuisine: "international", addOns: extra,
});

const makePlan = (days: number, eggMeals: number, eggQty = 2, extra?: Recipe["addOns"]): PlanDraft => ({
  recipes: [recipe("eggs", eggQty, extra), recipe("oats", 0)],
  days: Array.from({ length: days }, (_, day) => ({
    day, meals: Array.from({ length: 3 }, (_, slot) => ({
      mealType: (["breakfast", "lunch", "dinner"] as const)[slot]!,
      recipeId: day * 3 + slot < eggMeals ? "eggs" : "oats",
    })),
  })),
  notes: [],
});

describe("egg quantity sanity guard", () => {
  it("rejects the production-scale 114-egg basket for three adult portions in a week", () => {
    const plan = makePlan(7, 19); // 19 meals × 2 eggs × 3 portions = 114 eggs
    expect(eggQuantityProblems(plan, 3)).toEqual([expect.stringContaining("114 eggs")]);
  });

  it("permits ordinary egg-based breakfasts and a three-egg single-day meal", () => {
    expect(eggQuantityProblems(makePlan(7, 4), 3)).toEqual([]);
    expect(maxEggsForDays(1)).toBeGreaterThanOrEqual(3);
    expect(eggQuantityProblems(makePlan(1, 1, 3), 2)).toEqual([]);
  });

  it("includes eggs in diet-group add-ons, scaled to the full household", () => {
    const side: NonNullable<Recipe["addOns"]> = [{
      diet: "omnivore", portions: 1,
      ingredients: [{ ingredientId: "eggs", quantityPerPortion: 2, unit: "pc" }],
      note: "Separate side",
    }];
    expect(recipeEggsPerPortion(recipe("oats", 0, side), 2)).toBe(1);
    const plan = makePlan(7, 0);
    plan.recipes[1] = recipe("oats", 0, side);
    expect(eggQuantityProblems(plan, 2).length).toBe(1); // 21 sides × 1 egg per adult equivalent
  });

  it("rejects invalid household portion math instead of accepting a nonsensical basket", () => {
    expect(eggQuantityProblems(makePlan(7, 1), 0)).toEqual([expect.stringContaining("Invalid household")]);
  });
});

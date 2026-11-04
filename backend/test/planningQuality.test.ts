import { describe, expect, it } from "vitest";
import { adultCarbCeiling, adultFatCeiling, nutritionFeedback, planningAdvice, recipeProfile, recalculatePlanCalories } from "../src/domain/planningQuality.js";
import { finalList } from "../src/planner/generate.js";
import type { PlanDraft } from "../src/domain/types.js";
import { catalog } from "./catalog.js";
import { offer, prefs } from "./fixtures.js";

const ricePlan: PlanDraft = {
  recipes: [{ id: "rice", name: "Rice", mealType: "dinner", prepMinutes: 20, kcalPerPortion: 2200,
    difficulty: "novice", cuisine: "international", steps: ["Cook rice."],
    ingredients: [{ ingredientId: "rice", quantityPerPortion: 10, unit: "g" }] }],
  days: [{ day: 0, meals: ["breakfast", "lunch", "dinner"].map((mealType) =>
    ({ mealType: mealType as "breakfast" | "lunch" | "dinner", recipeId: "rice" })) }], notes: [],
};

describe("deterministic nutrition checks", () => {
  it("rejects a strict carbohydrate excess with a quantified total-carb cap", () => {
    expect(adultCarbCeiling(prefs({diet: "keto"}))).toBe(50);
    expect(adultCarbCeiling(prefs({diet: "low_carb"}))).toBe(130);
    const large = {...ricePlan, recipes: [{...ricePlan.recipes[0]!, ingredients: [
      {ingredientId: "rice", quantityPerPortion: 100, unit: "g" as const}]}]};
    expect(nutritionFeedback(large, prefs({diet: "keto"}), catalog(), true).join(" ")).toContain("50 g planning cap");
    expect(nutritionFeedback(large, prefs({diet: "low_carb"}), catalog(), true).join(" ")).toContain("130 g planning cap");
  });
  it("does not certify strict carbs when required composition data is unknown", () => {
    const ingredients = catalog();
    ingredients.set("rice", {...ingredients.get("rice")!, carbsPerUnit: null});
    expect(nutritionFeedback(ricePlan, prefs({diet: "keto"}), ingredients, true).join(" "))
      .toContain("strict carbohydrate limit cannot be verified");
  });
  it("replaces a made-up calorie label with ingredient-derived energy", () => {
    const plan = recalculatePlanCalories(ricePlan, catalog());
    expect(plan.recipes[0]!.kcalPerPortion).toBe(36); // 10 g dry rice × 360 kcal / 100 g
    const feedback = nutritionFeedback(plan, prefs({ days: 1 }), catalog()).join(" ");
    expect(feedback).toContain("108 ingredient-derived kcal");
    expect(feedback).toContain("fruit and vegetables");
    expect(ricePlan.recipes[0]!.kcalPerPortion).toBe(2200);
  });

  it("does not call missing data a zero-calorie, zero-fat diet", () => {
    const ingredients = catalog();
    ingredients.set("rice", { ...ingredients.get("rice")!, fatPerUnit: null, kcalPerUnit: null });
    expect(recipeProfile(ricePlan.recipes[0]!, ingredients)).toMatchObject({ kcal: null, macros: null });
  });

  it("still checks known calorie quantities when a different nutrient is unknown", () => {
    const ingredients = catalog();
    ingredients.set("rice", { ...ingredients.get("rice")!, fatPerUnit: null });
    expect(nutritionFeedback(ricePlan, prefs(), ingredients).join(" ")).toContain("108 ingredient-derived kcal");
  });

  it("does not impose standard adult fat ceilings on keto/low-carb choices", () => {
    expect(adultFatCeiling(prefs({ diet: "keto" }))).toBeNull();
    expect(adultFatCeiling(prefs({ diet: "low_carb" }))).toBeNull();
    expect(adultFatCeiling(prefs())).toBe(0.35);
  });

  it("keeps partial meal plans and children's needs distinct from full adult nutrition", () => {
    expect(nutritionFeedback(ricePlan, prefs({ mealsPerDay: 1 }), catalog())).toEqual([]);
    expect(planningAdvice(prefs({ locale: "en", children: 2, childrenAges: [5, 1] })).join(" "))
      .toContain("do not follow adults' calorie restriction");
  });
});

describe("whole-pack spending and reserve", () => {
  it("does not spend a price-change reserve on an optional premium upgrade", () => {
    const ingredients = catalog();
    const plan: PlanDraft = { ...ricePlan, recipes: [{ ...ricePlan.recipes[0]!,
      ingredients: [{ ingredientId: "apples", quantityPerPortion: 100, unit: "g" }] }],
    days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "rice" }] }] };
    const offers = new Map([["apples", [
      offer({ ingredientId: "apples", packSize: 1, price: 10, qualityScore: 50 }),
      offer({ ingredientId: "apples", packSize: 1, price: 95, qualityScore: 95 }),
    ]]]);
    const grocery = finalList(plan, { prefs: prefs({ adults: 1, days: 1, budgetEur: 100 }),
      ingredients, startDate: "2026-11-02", offers: { byIngredient: offers, staleChains: [] } });
    expect(grocery.total).toBe(10);
    expect(grocery.lines[0]!.packs).toBe(1);
    expect(grocery.lines[0]!.leftover).toBeCloseTo(0.9);
    // The 90% ceiling is for optional upgrades; nutrition/essential purchases may use the actual budget.
  });
});

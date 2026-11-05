import { describe, expect, it } from "vitest";
import { buildGroceryList } from "../src/domain/grocery.js";
import { dietPortions, householdDiets } from "../src/domain/household.js";
import { dietsAllowing, exclusionReason, validatePlanSafety } from "../src/domain/safety.js";
import type { PlanDraft } from "../src/domain/types.js";
import { ING, ingredients, offer, prefs } from "./fixtures.js";

// 3 meat eaters and 1 vegan.
const household = prefs({ adults: 4, dietGroups: [{ diet: "vegan", adults: 1, children: 0 }] });

const plan: PlanDraft = {
  recipes: [{
    id: "r", name: "Картофена яхния", mealType: "dinner", prepMinutes: 40, kcalPerPortion: 500,
    difficulty: "moderate", cuisine: "bulgarian", steps: ["Сварете картофите."],
    ingredients: [{ ingredientId: "potatoes", quantityPerPortion: 300, unit: "g" }],
    addOns: [{ diet: "omnivore", portions: 3, note: "Изпържете филето отделно.",
      ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 150, unit: "g" }] }],
  }],
  days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "r" }] }],
  notes: [],
};

describe("mixed-diet households", () => {
  it("splits the portions by diet", () => {
    expect(dietPortions(household)).toEqual([{ diet: "omnivore", portions: 3 }, { diet: "vegan", portions: 1 }]);
    expect(householdDiets(household)).toEqual(["omnivore", "vegan"]);
    expect(dietPortions(prefs())).toEqual([{ diet: "omnivore", portions: 2 }]);
  });

  it("keeps the shared dish safe for everyone and meat for the meat eaters' add-on", () => {
    expect(exclusionReason(ING.chicken_breast!, household)).toBe("diet:vegan");
    expect(exclusionReason(ING.potatoes!, household)).toBeNull();
    expect(dietsAllowing(ING.chicken_breast!, household)).toEqual(["omnivore"]);
  });

  it("accepts meat in the omnivore add-on and rejects it in the shared base or a vegan add-on", () => {
    const allowed = new Set(Object.keys(ING));
    expect(validatePlanSafety(plan, ingredients(), allowed, household)).toEqual([]);

    const inBase: PlanDraft = { ...plan, recipes: [{ ...plan.recipes[0]!, ingredients: [
      ...plan.recipes[0]!.ingredients, { ingredientId: "chicken_breast", quantityPerPortion: 100, unit: "g" }] }] };
    expect(validatePlanSafety(inBase, ingredients(), allowed, household).map((v) => v.kind)).toEqual(["diet"]);

    const veganAddOn: PlanDraft = { ...plan, recipes: [{ ...plan.recipes[0]!, addOns: [{ ...plan.recipes[0]!.addOns![0]!, diet: "vegan", portions: 1 }] }] };
    expect(validatePlanSafety(veganAddOn, ingredients(), allowed, household)[0]?.detail).toContain("vegan add-on");
  });

  it("rejects count units for potatoes and meat in diet add-ons before grocery math", () => {
    const allowed = new Set(Object.keys(ING));
    for (const ingredientId of ["potatoes", "chicken_breast"]) {
      const invalid: PlanDraft = {
        ...plan,
        recipes: [{ ...plan.recipes[0]!, addOns: [{
          ...plan.recipes[0]!.addOns![0]!,
          ingredients: [{ ingredientId, quantityPerPortion: 2, unit: "pc" }],
        }] }],
      };
      const violations = validatePlanSafety(invalid, ingredients(), allowed, household);
      expect(violations.some(v => v.kind === "unit" && v.detail.includes(ingredientId))).toBe(true);
    }
  });

  it("rejects millilitres for a weighed ingredient in the shared recipe and add-ons", () => {
    const allowed = new Set(Object.keys(ING));
    const badBase: PlanDraft = { ...plan, recipes: [{
      ...plan.recipes[0]!,
      ingredients: [{ ingredientId: "potatoes", quantityPerPortion: 250, unit: "ml" }],
    }] };
    const badAddOn: PlanDraft = { ...plan, recipes: [{
      ...plan.recipes[0]!,
      addOns: [{ ...plan.recipes[0]!.addOns![0]!,
        ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 150, unit: "ml" }] }],
    }] };
    expect(validatePlanSafety(badBase, ingredients(), allowed, household)
      .some(v => v.kind === "unit" && v.detail.includes("must be measured in g"))).toBe(true);
    expect(validatePlanSafety(badAddOn, ingredients(), allowed, household)
      .some(v => v.kind === "unit" && v.detail.includes("must be measured in g"))).toBe(true);
  });

  it("rejects grams for a liquid ingredient rather than assuming a density", () => {
    const liquid = { ...ING.rice!, id: "sunflower_oil", nameEn: "Sunflower oil",
      nameBg: "Олио", baseUnit: "l" as const, category: "oil" };
    const catalog = ingredients();
    catalog.set(liquid.id, liquid);
    const allowed = new Set(catalog.keys());
    const wrongBase: PlanDraft = { ...plan, recipes: [{
      ...plan.recipes[0]!, ingredients: [{ ingredientId: liquid.id, quantityPerPortion: 50, unit: "g" }],
    }] };
    const wrongAddOn: PlanDraft = { ...plan, recipes: [{
      ...plan.recipes[0]!, addOns: [{ ...plan.recipes[0]!.addOns![0]!,
        ingredients: [{ ingredientId: liquid.id, quantityPerPortion: 50, unit: "g" }] }],
    }] };
    expect(validatePlanSafety(wrongBase, catalog, allowed, household).some(v => v.kind === "unit")).toBe(true);
    expect(validatePlanSafety(wrongAddOn, catalog, allowed, household).some(v => v.kind === "unit")).toBe(true);
    const correct: PlanDraft = { ...plan, recipes: [{
      ...plan.recipes[0]!, addOns: [{ ...plan.recipes[0]!.addOns![0]!,
        ingredients: [{ ingredientId: liquid.id, quantityPerPortion: 50, unit: "ml" }] }],
    }] };
    expect(validatePlanSafety(correct, catalog, allowed, household)).toEqual([]);
  });

  it("rejects excessive or invalid diet-group portions before scaling groceries", () => {
    const allowed = new Set(Object.keys(ING));
    const withPortions = (portions: number): PlanDraft => ({
      ...plan,
      recipes: [{ ...plan.recipes[0]!, addOns: [{
        ...plan.recipes[0]!.addOns![0]!, portions,
      }] }],
    });
    expect(validatePlanSafety(withPortions(3), ingredients(), allowed, household)).toEqual([]);
    for (const invalid of [0, -1, 30, 100, Number.NaN, Number.POSITIVE_INFINITY]) {
      const errors = validatePlanSafety(withPortions(invalid), ingredients(), allowed, household);
      expect(errors.some(v => v.kind === "quantity" && v.detail.includes("group maximum is 3"))).toBe(true);
    }
  });

  it("keeps eggs counted as individual pieces in a valid omnivore add-on", () => {
    const valid: PlanDraft = {
      ...plan,
      recipes: [{ ...plan.recipes[0]!, addOns: [{
        ...plan.recipes[0]!.addOns![0]!,
        ingredients: [{ ingredientId: "eggs", quantityPerPortion: 1, unit: "pc" }],
      }] }],
    };
    expect(validatePlanSafety(valid, ingredients(), new Set(Object.keys(ING)), household)).toEqual([]);
  });

  it("buys the base for everyone and the add-on for its group only", () => {
    const offers = new Map([
      ["potatoes", [offer({ ingredientId: "potatoes", packSize: 1, price: 1 })]],
      ["chicken_breast", [offer({ ingredientId: "chicken_breast", packSize: 0.5, price: 4 })]],
    ]);
    const list = buildGroceryList(plan, ingredients(), offers, 4, "2026-11-02", true);
    const need = (id: string) => list.lines.find((l) => l.ingredientId === id)!.quantityNeeded;
    expect(need("potatoes")).toBeCloseTo(1.2); // 300 g × 4 people
    expect(need("chicken_breast")).toBeCloseTo(0.45); // 150 g × 3 meat eaters
  });
});

import { describe, expect, it } from "vitest";
import { buildGroceryList } from "../src/domain/grocery.js";
import { householdPortions } from "../src/domain/household.js";
import { auditSavedGroceryCoverage } from "../src/domain/groceryCoverageAudit.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";
import type { PlanDraft } from "../src/domain/types.js";

const plan: PlanDraft = {
  recipes: [{
    id: "family-lunch", name: "Family lunch", mealType: "lunch",
    ingredients: [{ ingredientId: "potatoes", quantityPerPortion: 250, unit: "g" },
      { ingredientId: "eggs", quantityPerPortion: 1, unit: "pc" }],
    steps: ["Cook"], prepMinutes: 20, kcalPerPortion: 500, difficulty: "novice", cuisine: "bulgarian",
  }],
  days: [{ day: 0, meals: [{ mealType: "lunch", recipeId: "family-lunch" }] }],
  notes: [],
};

describe("saved family menu pack coverage", () => {
  it.each([
    { ages: [5, 9], expected: 3.4 },
    { ages: [3, 5], expected: 3 },
    // A one-year-old eats the separate toddler menu, not a share of the family dish (library/littlePlanner.ts).
    { ages: [1, 5], expected: 2.6 },
    { ages: [14, 16], expected: 4 },
  ])("covers portion scaling, egg pieces, packs and costs for child ages $ages", ({ ages, expected }) => {
    const portions = householdPortions(prefs({ adults: 2, children: 2, childrenAges: ages }));
    expect(portions).toBeCloseTo(expected);
    const catalogItems = catalog();
    const grocery = buildGroceryList(plan, catalogItems, catalogOffers(), portions, "2026-11-11", true);
    expect(auditSavedGroceryCoverage(plan, catalogItems, portions, grocery)).toEqual([]);
    const eggs = grocery.lines.find((line) => line.ingredientId === "eggs")!;
    expect(eggs.quantityNeeded).toBe(Math.ceil(portions));
    expect(grocery.total).toBe(Math.round(grocery.lines.reduce((sum, l) => sum + l.cost, 0) * 100) / 100);
  });

  it("rejects a cart short of a family-size recipe even if the total is under budget", () => {
    const catalogItems = catalog();
    const grocery = buildGroceryList(plan, catalogItems, catalogOffers(), 3.4, "2026-11-11", true);
    const tampered = { ...grocery, lines: grocery.lines.map(l =>
      l.ingredientId === "potatoes" ? { ...l, packs: 0, cost: 0 } : l) };
    expect(auditSavedGroceryCoverage(plan, catalogItems, 3.4, tampered).join(" ")).toContain("potatoes");
  });

  it("rejects unrecognized recipe ids and ingredient ids instead of silently dropping them", () => {
    const catalogItems = catalog();
    const grocery = buildGroceryList(plan, catalogItems, catalogOffers(), 3.4, "2026-11-11", true);
    const missingRecipe: PlanDraft = { ...plan, days: [{ day: 0, meals: [{ mealType: "lunch", recipeId: "missing" }] }] };
    expect(auditSavedGroceryCoverage(missingRecipe, catalogItems, 3.4, grocery).join(" ")).toContain("missing");
    const missingIngredient: PlanDraft = { ...plan, recipes: [{ ...plan.recipes[0]!,
      ingredients: [{ ingredientId: "not-in-catalog", quantityPerPortion: 30, unit: "g" }] }] };
    expect(auditSavedGroceryCoverage(missingIngredient, catalogItems, 3.4, grocery).join(" ")).toContain("not-in-catalog");
  });
  it("includes separately portioned diet-group add-ons in the shopping audit", () => {
    const catalogItems = catalog();
    const mixedPlan: PlanDraft = { ...plan, recipes: [{
      ...plan.recipes[0]!,
      addOns: [{ diet: "vegetarian", portions: 0.6, note: "Side portion",
        ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }] }],
    }] };
    const grocery = buildGroceryList(mixedPlan, catalogItems, catalogOffers(), 2.6, "2026-11-11", true);
    expect(auditSavedGroceryCoverage(mixedPlan, catalogItems, 2.6, grocery)).toEqual([]);
    const short = { ...grocery, lines: grocery.lines.filter(l => l.ingredientId !== "rice") };
    expect(auditSavedGroceryCoverage(mixedPlan, catalogItems, 2.6, short).join(" ")).toContain("rice");
  });

  it("does not require buying ingredients explicitly declared in pantry", () => {
    const catalogItems = catalog();
    const pantry = new Set(["potatoes"]);
    const grocery = buildGroceryList(plan, catalogItems, catalogOffers(), 3.4, "2026-11-11", true, pantry);
    expect(auditSavedGroceryCoverage(plan, catalogItems, 3.4, grocery, pantry)).toEqual([]);
  });

});

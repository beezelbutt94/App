import { describe, expect, it } from "vitest";
import { buildIngredientList } from "../src/domain/grocery.js";
import { householdPortions } from "../src/domain/household.js";
import { auditListCoverage } from "../src/domain/groceryCoverageAudit.js";
import { catalog } from "./catalog.js";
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

describe("saved family menu list coverage", () => {
  it.each([
    { ages: [5, 9], expected: 3.4 },
    { ages: [3, 5], expected: 3 },
    // A one-year-old eats the separate toddler menu, not a share of the family dish (library/littlePlanner.ts).
    { ages: [1, 5], expected: 2.6 },
    { ages: [14, 16], expected: 4 },
  ])("covers portion scaling and whole egg pieces for child ages $ages", ({ ages, expected }) => {
    const portions = householdPortions(prefs({ adults: 2, children: 2, childrenAges: ages }));
    expect(portions).toBeCloseTo(expected);
    const catalogItems = catalog();
    const list = buildIngredientList(plan, catalogItems, portions, "2026-11-11");
    expect(auditListCoverage(plan, catalogItems, portions, list)).toEqual([]);
    const eggs = list.lines.find((line) => line.ingredientId === "eggs")!;
    expect(eggs.quantityNeeded).toBe(Math.ceil(portions));
  });

  it("rejects a list short of a family-size recipe", () => {
    const catalogItems = catalog();
    const list = buildIngredientList(plan, catalogItems, 3.4, "2026-11-11");
    const tampered = { ...list, lines: list.lines.map(l =>
      l.ingredientId === "potatoes" ? { ...l, quantityNeeded: l.quantityNeeded / 2 } : l) };
    expect(auditListCoverage(plan, catalogItems, 3.4, tampered).join(" ")).toContain("potatoes");
    const zero = { ...list, lines: list.lines.map(l => l.ingredientId === "eggs" ? { ...l, quantityNeeded: 0 } : l) };
    expect(auditListCoverage(plan, catalogItems, 3.4, zero).join(" ")).toContain("Invalid amount for eggs");
  });

  it("accepts a list that covers a need with several lines, as a swap leaves it", () => {
    const catalogItems = catalog();
    const list = buildIngredientList(plan, catalogItems, 3.4, "2026-11-11");
    const split = { ...list, lines: list.lines.flatMap(l => l.ingredientId === "potatoes"
      ? [{ ...l, quantityNeeded: 0.5 }, { ...l, quantityNeeded: l.quantityNeeded - 0.5 }] : [l]) };
    expect(auditListCoverage(plan, catalogItems, 3.4, split)).toEqual([]);
  });

  it("rejects unrecognized recipe ids and ingredient ids instead of silently dropping them", () => {
    const catalogItems = catalog();
    const list = buildIngredientList(plan, catalogItems, 3.4, "2026-11-11");
    const missingRecipe: PlanDraft = { ...plan, days: [{ day: 0, meals: [{ mealType: "lunch", recipeId: "missing" }] }] };
    expect(auditListCoverage(missingRecipe, catalogItems, 3.4, list).join(" ")).toContain("missing");
    const missingIngredient: PlanDraft = { ...plan, recipes: [{ ...plan.recipes[0]!,
      ingredients: [{ ingredientId: "not-in-catalog", quantityPerPortion: 30, unit: "g" }] }] };
    expect(auditListCoverage(missingIngredient, catalogItems, 3.4, list).join(" ")).toContain("not-in-catalog");
  });

  it("includes separately portioned diet-group add-ons in the list audit", () => {
    const catalogItems = catalog();
    const mixedPlan: PlanDraft = { ...plan, recipes: [{
      ...plan.recipes[0]!,
      addOns: [{ diet: "vegetarian", portions: 0.6, note: "Side portion",
        ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }] }],
    }] };
    const list = buildIngredientList(mixedPlan, catalogItems, 2.6, "2026-11-11");
    expect(auditListCoverage(mixedPlan, catalogItems, 2.6, list)).toEqual([]);
    const short = { ...list, lines: list.lines.filter(l => l.ingredientId !== "rice") };
    expect(auditListCoverage(mixedPlan, catalogItems, 2.6, short).join(" ")).toContain("rice");
  });

  it("refuses a plan that uses fresh food after it has spoiled", () => {
    const catalogItems = catalog();
    const list = buildIngredientList(plan, catalogItems, 2, "2026-11-11");
    const late = { ...list, late: [{ ingredientId: "eggs", day: 9, cookBy: "2026-11-15" }] };
    expect(auditListCoverage(plan, catalogItems, 2, late).join(" ")).toContain("expire before use: eggs");
  });
});

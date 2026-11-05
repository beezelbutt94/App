import { describe, expect, it } from "vitest";
import { buildGroceryList } from "../src/domain/grocery.js";
import { auditGroceryWaste } from "../src/domain/wasteAudit.js";
import type { PlanDraft } from "../src/domain/types.js";
import { ingredients, offer } from "./fixtures.js";

const plan: PlanDraft = {
  recipes: [
    { id: "a", name: "Rice A", mealType: "dinner", prepMinutes: 20,
      kcalPerPortion: 300, difficulty: "moderate", cuisine: "bulgarian",
      steps: [], ingredients: [{ ingredientId: "rice", quantityPerPortion: 125, unit: "g" }] },
    { id: "b", name: "Rice B", mealType: "dinner", prepMinutes: 20,
      kcalPerPortion: 300, difficulty: "moderate", cuisine: "bulgarian",
      steps: [], ingredients: [{ ingredientId: "rice", quantityPerPortion: 125, unit: "g" }] },
  ],
  days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "a" }] },
    { day: 1, meals: [{ mealType: "dinner", recipeId: "b" }] }],
  notes: [],
};

describe("read-only zero-waste audit", () => {
  it("reports shared ingredients and leftover pack fractions without altering the basket", () => {
    const catalog = ingredients();
    const offers = new Map([["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2 })]]]);
    const grocery = buildGroceryList(plan, catalog, offers, 2, "2026-11-05", false);
    const before = JSON.stringify(grocery);
    const audit = auditGroceryWaste(plan, grocery);
    expect(audit.sharedIngredientCount).toBe(1);
    expect(audit.lines[0]).toMatchObject({
      ingredientId: "rice", required: 0.5, purchased: 1, leftover: 0.5, recipeCount: 2,
    });
    expect(audit.averageLeftoverShare).toBeCloseTo(0.5);
    expect(JSON.stringify(grocery)).toBe(before);
  });

  it("ignores recipes that are not scheduled in the menu", () => {
    const single: PlanDraft = {
      ...plan,
      days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "a" }] }],
    };
    const grocery = buildGroceryList(single, ingredients(),
      new Map([["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2 })]]]),
      2, "2026-11-05", false);
    const audit = auditGroceryWaste(single, grocery);
    expect(audit.sharedIngredientCount).toBe(0);
    expect(audit.lines[0]?.recipeCount).toBe(1);
  });

  it("returns zero metrics for an empty basket and preserves missing ingredient warnings", () => {
    const grocery = { lines: [], missing: ["rice"], late: [], total: 0, regularTotal: 0, savings: 0 };
    const audit = auditGroceryWaste(plan, grocery);
    expect(audit.averageLeftoverShare).toBe(0);
    expect(audit.sharedIngredientCount).toBe(0);
    expect(audit.missingIngredients).toEqual(["rice"]);
  });
});

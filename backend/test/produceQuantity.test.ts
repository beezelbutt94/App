import { describe, expect, it } from "vitest";
import { excessiveProduceProblems } from "../src/domain/produceQuantity.js";
import type { PlanDraft, Recipe } from "../src/domain/types.js";

function planFor(id: string, gramsPerPortion: number, days = 7): PlanDraft {
  const recipe: Recipe = {
    id: "dish", name: "Test dish", mealType: "lunch",
    ingredients: [{ ingredientId: id, quantityPerPortion: gramsPerPortion, unit: "g" }],
    steps: ["Cook"], prepMinutes: 20, kcalPerPortion: 400,
    difficulty: "novice", cuisine: "international", addOns: [],
  };
  return { recipes: [recipe], days: Array.from({ length: days }, (_, day) => ({
    day, meals: [{ mealType: "lunch" as const, recipeId: "dish" }],
  })), notes: [] };
}

describe("produce quantity regression guard", () => {
  it("rejects 20 kg of carrots for two people in a week", () => {
    expect(excessiveProduceProblems(planFor("carrots", 1500), 2).join(" ")).toContain("carrots");
  });
  it("rejects 80 kg of potatoes for two people in a week", () => {
    expect(excessiveProduceProblems(planFor("potatoes", 6000), 2).join(" ")).toContain("potatoes");
  });
  it("allows ordinary vegetables for a family of four", () => {
    expect(excessiveProduceProblems(planFor("carrots", 120), 4)).toEqual([]);
  });
  it("rejects invalid portions and nonfinite quantities", () => {
    expect(excessiveProduceProblems(planFor("carrots", 120), 0).length).toBeGreaterThan(0);
    expect(excessiveProduceProblems(planFor("carrots", Number.POSITIVE_INFINITY), 2).length).toBeGreaterThan(0);
  });
});

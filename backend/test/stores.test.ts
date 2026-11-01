import { describe, expect, it } from "vitest";
import { consolidateStores, storeKey } from "../src/domain/grocery.js";
import type { PlanDraft } from "../src/domain/types.js";
import { ingredients, offer } from "./fixtures.js";

const plan: PlanDraft = {
  recipes: [{ id: "r", name: "Ориз с картофи", mealType: "dinner", prepMinutes: 30, kcalPerPortion: 600, difficulty: "novice",
    cuisine: "bulgarian", steps: ["Сварете."], ingredients: [
      { ingredientId: "rice", quantityPerPortion: 100, unit: "g" }, { ingredientId: "potatoes", quantityPerPortion: 300, unit: "g" }] }],
  days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "r" }] }],
  notes: [],
};
const run = (offers: [string, string, number][], budget = 50) => {
  const map = new Map<string, ReturnType<typeof offer>[]>();
  for (const [id, store, price] of offers) map.set(id, [...(map.get(id) ?? []), offer({ ingredientId: id, packSize: 1, price, storeId: store })]);
  return [...new Set(consolidateStores(plan, ingredients(), map, 2, "2026-11-02", true, new Set(), budget).grocery.lines.map((l) => storeKey(l.offer)))].sort();
};

describe("fewer shops", () => {
  it("drops a shop that saves only a little", () => {
    // B is 0.50 € cheaper for potatoes: not worth a second trip.
    expect(run([["rice", "A", 2], ["potatoes", "A", 1.5], ["potatoes", "B", 1]])).toEqual(["A"]);
  });

  it("keeps a shop that saves a lot", () => {
    expect(run([["rice", "A", 2], ["rice", "B", 9], ["potatoes", "A", 8], ["potatoes", "B", 1]])).toEqual(["A", "B"]);
  });

  it("keeps a shop that is the only one selling something", () => {
    expect(run([["rice", "A", 2], ["potatoes", "B", 1]])).toEqual(["A", "B"]);
  });

  it("never goes over the budget to save a trip", () => {
    expect(run([["rice", "A", 2], ["potatoes", "A", 3], ["potatoes", "B", 1.5]], 4)).toEqual(["A", "B"]);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("../src/supabase.js", () => ({ db: () => { throw new Error("no database in this test"); }, must: <T>(r: { data: T }) => r.data }));

import { applySwap, planFromStored, reconcileGrocery, type StoredPlan } from "../src/domain/swap.js";
import { swappedStoredPlan } from "../src/planner/swap.js";
import type { Recipe } from "../src/domain/types.js";
import { ingredients, offer } from "./fixtures.js";

const stored = (recipeId: string, mealType = "dinner" as const) => ({ meal_type: mealType, recipe_id: recipeId });
const riceEveryDay: StoredPlan = {
  recipes: [{
    id: "rice", name: "Ориз", meal_type: "dinner", prep_minutes: 20, kcal_per_portion: 400, steps: [],
    ingredients: [{ ingredient_id: "rice", quantity_per_portion: 100, unit: "g" }],
  }],
  days: [0, 1, 2, 3].map((day) => ({ day, date: `2026-11-0${day + 2}`, meals: [stored("rice")] })),
  notes: ["Бюджетът е спазен."],
  guidance: ["Пий вода."],
};
const chicken: Recipe = {
  id: "rice-s1", name: "Пиле на фурна", mealType: "dinner", prepMinutes: 40, kcalPerPortion: 500, steps: [], difficulty: "moderate",
  cuisine: "bulgarian", ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 200, unit: "g" }],
};
const offers = new Map([
  ["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2.5 })]],
  ["chicken_breast", [offer({ ingredientId: "chicken_breast", packSize: 0.5, price: 5 })]],
]);
const name = (id: string) => ({ chicken_breast: "пилешко филе", rice: "ориз" })[id] ?? id;

describe("the plan saved after a swap", () => {
  it("tells the household to freeze the meat the swap relies on freezing", () => {
    // Day 3 of the trip gets chicken (fridge life 2 days): accepted because it is frozen on shopping day.
    const next = applySwap(planFromStored(riceEveryDay), 3, 0, chicken);
    const reconciled = reconcileGrocery(next, [], ingredients(), offers, 1, "2026-11-02", true);
    expect(reconciled.late).toEqual([]);
    const saved = swappedStoredPlan(riceEveryDay, next, reconciled.freeze, "2026-11-02", 1, ingredients(), name, "bg", () => []);
    expect(saved.notes).toEqual([
      "Бюджетът е спазен.", "Замрази в деня на пазаруване: пилешко филе. Размрази в хладилника вечерта преди ястието.",
    ]);
    expect(saved.days[3]).toMatchObject({ day: 3, date: "2026-11-05", meals: [{ meal_type: "dinner", recipe_id: "rice-s1" }] });
    expect(saved.recipes.map((r) => r.id)).toEqual(["rice", "rice-s1"]);
    expect(saved.guidance).toEqual(["Пий вода."]);
  });

  it("drops the freezer note when the swap takes the frozen meat off the plan", () => {
    const withChicken = applySwap(planFromStored(riceEveryDay), 3, 0, chicken);
    const before = swappedStoredPlan(riceEveryDay, withChicken, ["chicken_breast"], "2026-11-02", 1, ingredients(), name, "bg", () => []);
    const rice = planFromStored(riceEveryDay).recipes[0]!;
    const back = applySwap(planFromStored(before), 3, 0, { ...rice, id: "rice-s2" });
    const reconciled = reconcileGrocery(back, [], ingredients(), offers, 1, "2026-11-02", true);
    const saved = swappedStoredPlan(before, back, reconciled.freeze, "2026-11-02", 1, ingredients(), name, "bg", () => []);
    expect(saved.notes).toEqual(["Бюджетът е спазен."]);
  });
});

import { describe, expect, it } from "vitest";
import { bestUnitPrices, buildGroceryList } from "../src/domain/grocery.js";
import { atHome, withPantry } from "../src/domain/pantry.js";
import type { PlanDraft } from "../src/domain/types.js";
import { ingredients, offer, prefs } from "./fixtures.js";

const plan: PlanDraft = {
  recipes: [{ id: "r", name: "Палачинки с мед", mealType: "breakfast", prepMinutes: 20, kcalPerPortion: 450,
    difficulty: "novice" as const, cuisine: "bulgarian" as const, steps: [],
    ingredients: [
      { ingredientId: "flour", quantityPerPortion: 80, unit: "g" },
      { ingredientId: "honey", quantityPerPortion: 20, unit: "g" },
      { ingredientId: "eggs", quantityPerPortion: 1, unit: "pc" },
    ] }],
  days: [{ day: 0, meals: [{ mealType: "breakfast", recipeId: "r" }] }],
  notes: [],
};
const offers = new Map([
  ["flour", [offer({ ingredientId: "flour", packSize: 1, price: 1.2 })]],
  ["honey", [offer({ ingredientId: "honey", packSize: 0.4, price: 5 })]],
  ["eggs", [offer({ ingredientId: "eggs", packSize: 10, price: 3 })]],
]);

describe("pantry check", () => {
  it("counts only shelf-stable staples as already at home", () => {
    const home = atHome(prefs({ pantry: ["honey", "chicken_breast", "unknown"] }), ingredients());
    expect([...home]).toEqual(["honey"]);
    expect(atHome(prefs(), ingredients()).size).toBe(0);
  });

  it("leaves pantry staples off the shopping list", () => {
    const home = atHome(prefs({ pantry: ["honey"] }), ingredients());
    const all = buildGroceryList(plan, ingredients(), offers, 2, "2026-11-02", true);
    const list = buildGroceryList(plan, ingredients(), offers, 2, "2026-11-02", true, home);
    expect(all.lines.map((l) => l.ingredientId).sort()).toEqual(["eggs", "flour", "honey"]);
    expect(list.lines.map((l) => l.ingredientId).sort()).toEqual(["eggs", "flour"]);
    expect(list.missing).toEqual([]);
    expect(list.total).toBeCloseTo(all.total - 5, 2);
  });

  it("shows pantry staples to the Chef at 0 EUR, even when no store sells them", () => {
    const prices = withPantry(bestUnitPrices(new Map([["flour", offers.get("flour")!]]), true), new Set(["honey"]));
    expect(prices.get("honey")).toEqual({ perUnit: 0, promo: false, estimated: false, atHome: true });
    expect(prices.get("flour")?.perUnit).toBe(1.2);
  });
});

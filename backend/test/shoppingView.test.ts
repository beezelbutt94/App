import { describe, expect, it } from "vitest";
import { buildShoppingView } from "../src/domain/shoppingView.js";
import type { GroceryResult, GroceryLine } from "../src/domain/grocery.js";
import type { PlanDraft } from "../src/domain/types.js";
import { ING, ingredients, offer } from "./fixtures.js";

const plan: PlanDraft = {
  recipes: [{
    id: "omelette", name: "Омлет", mealType: "breakfast", prepMinutes: 10,
    kcalPerPortion: 200, difficulty: "novice", cuisine: "bulgarian", steps: [],
    ingredients: [{ ingredientId: "eggs", quantityPerPortion: 2, unit: "pc" }],
  }],
  days: [{ day: 0, meals: [{ mealType: "breakfast", recipeId: "omelette" }] }],
  notes: [],
};

function line(ingredientId: string, cost: number, source: "baseline" | "kzp_open_data"): GroceryLine {
  const unit = ingredientId === "eggs" ? 10 : 1;
  const o = offer({ ingredientId, packSize: unit, price: cost, source });
  return {
    ingredientId, trip: 0, shopOn: "2026-11-05", offer: o, packs: 1,
    quantityNeeded: ingredientId === "eggs" ? 2 : 0.3,
    unitPrice: cost, cost, regularCost: cost, isPromo: false,
    risk: ING[ingredientId]!.perishability, cookBy: null,
    leftover: unit - (ingredientId === "eggs" ? 2 : 0.3),
    priceSource: source,
  };
}

describe("shopping-mode projection", () => {
  it("groups purchases and explains egg packs without converting pieces to kilograms", () => {
    const grocery: GroceryResult = {
      lines: [line("eggs", 3, "kzp_open_data"), line("flour", 1.2, "baseline")],
      missing: [], late: [], total: 4.2, regularTotal: 4.2, savings: 0,
    };
    const view = buildShoppingView(grocery, plan, ingredients());
    const eggs = view.groups.flatMap((group) => group.items).find((item) => item.ingredientId === "eggs")!;
    expect(eggs.unit).toBe("pc");
    expect(eggs.needed).toBe(2);
    expect(eggs.purchased).toBe(10);
    expect(eggs.leftover).toBe(8);
    expect(eggs.recipeNames).toEqual(["Омлет"]);
    expect(view.pricedSubtotalEur).toBe(3);
    expect(view.estimatedSubtotalEur).toBe(1.2);
    expect(view.complete).toBe(true);
  });

  it("marks an incomplete basket without inventing a missing product price", () => {
    const grocery: GroceryResult = {
      lines: [line("eggs", 3, "kzp_open_data")],
      missing: ["rice", "rice"], late: [], total: 3, regularTotal: 3, savings: 0,
    };
    const view = buildShoppingView(grocery, plan, ingredients());
    expect(view.complete).toBe(false);
    expect(view.missingIngredientIds).toEqual(["rice"]);
    expect(view.pricedSubtotalEur).toBe(3);
  });
});

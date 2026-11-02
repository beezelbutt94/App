import { describe, expect, it } from "vitest";
import { bestUnitPrices, buildGroceryList, chooseOffer, upgradeQuality } from "../src/domain/grocery.js";
import { ingredients } from "./fixtures.js";
import type { Offer, PlanDraft } from "../src/domain/types.js";

const offer = (packSize: number, price: number): Offer => ({
  ingredientId: "apples", productId: "p1", storeId: "s1", chain: "kaufland",
  name: "Apples", packSize, price, promoPrice: null, lowQuality: false,
  qualityScore: 50, source: "scraper", validTo: null,
});

describe("grocery pack selection validation", () => {
  it("rejects invalid household quantities", () => {
    for (const qty of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(chooseOffer(qty, [offer(1, 2)], false)).toBeNull();
  });
  it("ignores invalid pack sizes and prices", () => {
    expect(chooseOffer(1, [offer(Number.NaN, 2), offer(1, Number.NaN), offer(1, 3)], false)?.offer.price).toBe(3);
  });
  it("rounds packs up and compares actual basket cost", () => {
    const result = chooseOffer(1.2, [offer(1, 2), offer(2, 3.5)], false);
    expect(result?.packs).toBe(1);
    expect(result?.offer.packSize).toBe(2);
  });
});

// Invalid offers must stay excluded when estimating feasibility and when upgrading a finished list.

it("uses the same valid prices for feasibility and pack selection", () => {
  const valid = offer(1, 3);
  const bad = [offer(Infinity, 2), offer(1, -2), { ...offer(1, 2), promoPrice: 3 }];
  expect(bestUnitPrices(new Map([["apples", [...bad, valid]]]), false).get("apples")?.perUnit).toBe(3);
});

it("never upgrades a valid basket to a corrupt higher-quality offer", () => {
  const rice = { ...offer(1, 3), ingredientId: "rice" };
  const plan: PlanDraft = { recipes: [{ id: "r", name: "Rice", mealType: "dinner", ingredients: [
    { ingredientId: "rice", quantityPerPortion: 100, unit: "g" }], steps: [], prepMinutes: 20,
    kcalPerPortion: 360, difficulty: "novice", cuisine: "international" }],
    days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "r" }] }], notes: [] };
  const offers = new Map([["rice", [rice, { ...rice, packSize: Infinity, qualityScore: 100 },
    { ...rice, price: -3, qualityScore: 100 }]]]);
  const base = buildGroceryList(plan, ingredients(), offers, 2, "2026-11-02", true);
  const upgraded = upgradeQuality(base, offers, 100);
  expect(upgraded.total).toBe(3);
  expect(upgraded.upgrades).toBe(0);
  expect(upgraded.lines[0]?.packs).toBe(1);
});

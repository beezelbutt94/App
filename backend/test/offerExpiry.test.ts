import { describe, expect, it } from "vitest";
import { buildGroceryList, upgradeQuality } from "../src/domain/grocery.js";
import { reconcileGrocery } from "../src/domain/swap.js";
import type { PlanDraft } from "../src/domain/types.js";
import { catalog } from "./catalog.js";
import { offer } from "./fixtures.js";

const plan: PlanDraft = { recipes: [{ id: "milk", name: "Milk", mealType: "breakfast", prepMinutes: 1,
  difficulty: "novice", cuisine: "international", kcalPerPortion: 120, steps: ["Serve."],
  ingredients: [{ ingredientId: "milk", quantityPerPortion: 200, unit: "ml" }] }],
days: Array.from({ length: 8 }, (_, day) => ({ day, meals: day === 0 || day === 7
  ? [{ mealType: "breakfast" as const, recipeId: "milk" }] : [] })), notes: [] };

describe("future-trip prices", () => {
  it("does not fund a later shopping trip with an already expired promotion", () => {
    const offers = new Map([["milk", [
      offer({ ingredientId: "milk", packSize: 0.5, price: 3, promoPrice: 1.5, validTo: "2026-11-04" }),
      offer({ ingredientId: "milk", packSize: 0.5, price: 4, validTo: null }),
    ]]]);
    const result = buildGroceryList(plan, catalog(), offers, 1, "2026-11-03", true);
    expect(result.lines.map((l) => [l.shopOn, l.cost])).toEqual([["2026-11-03", 1.5], ["2026-11-10", 4]]);
    expect(result.total).toBe(5.5);
    expect(reconcileGrocery(plan, [], catalog(), offers, 1, "2026-11-03", true).total).toBe(5.5);
  });

  it("does not reintroduce an expired quote during premium-product upgrades", () => {
    const offers = new Map([["milk", [
      offer({ ingredientId: "milk", productId: "regular", packSize: 0.5, price: 1, qualityScore: 50 }),
      offer({ ingredientId: "milk", productId: "expiring-premium", packSize: 0.5, price: 3,
        qualityScore: 95, validTo: "2026-11-04" }),
    ]]]);
    const list = buildGroceryList(plan, catalog(), offers, 1, "2026-11-03", true);
    const upgraded = upgradeQuality(list, offers, 20);
    expect(upgraded.lines.find((l) => l.trip === 1)!.offer.productId).toBe("regular");
  });

  it("keeps multi-week planning possible with an explicitly estimated regular-price forecast", () => {
    const offers = new Map([["milk", [offer({ ingredientId: "milk", packSize: 0.5, price: 3,
      promoPrice: 1.5, loyaltyPrice: 1, validTo: "2026-11-04" })]]]);
    const list = buildGroceryList(plan, catalog(), offers, 1, "2026-11-03", true);
    const future = list.lines.find((line) => line.trip === 1)!;
    expect(future.cost).toBe(3);
    expect(future.priceSource).toBe("baseline");
    expect(future.offer.promoPrice).toBeNull();
    expect(future.offer.loyaltyPrice).toBeNull();
    expect(list.total).toBe(4.5);
  });

  it("allows a free quality improvement even when essential purchases already use the reserve", () => {
    const cheap = offer({ ingredientId: "milk", productId: "standard", packSize: 0.5, price: 47.5, qualityScore: 50 });
    const better = offer({ ...cheap, productId: "better-same-price", qualityScore: 90 });
    const offers = new Map([["milk", [cheap, better]]]);
    const list = buildGroceryList(plan, catalog(), new Map([["milk", [cheap]]]), 1, "2026-11-03", true);
    const improved = upgradeQuality(list, offers, 100, 0.1);
    expect(improved.total).toBe(95);
    expect(improved.lines.every((line) => line.offer.productId === "better-same-price")).toBe(true);
  });
});

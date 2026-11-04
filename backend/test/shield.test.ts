/**
 * Operation Shield dry runs: money is computed in code to the cent (an AI never sets a price or a total), and a
 * declared allergy is a hard rejection whatever the AI proposes.
 */
import { describe, expect, it } from "vitest";
import { buildGroceryList } from "../src/domain/grocery.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import type { Ingredient, PlanDraft } from "../src/domain/types.js";
import { ING, ingredients, offer, prefs } from "./fixtures.js";

const stable = (id: string, nameBg: string, extra: Partial<Ingredient> = {}): Ingredient => ({
  ...ING.rice!, id, nameEn: id, nameBg, perishability: "stable", shelfLifeDays: 365, allergens: [], ...extra,
});

describe("Financist: the cart total is exact to the cent", () => {
  // Ten items with prices that break naive float sums (0.1 + 0.2, x.x5 halves, promotions, several packs).
  const items: [string, number, number | null, number][] = [
    ["i1", 0.1, null, 1], ["i2", 0.2, null, 1], ["i3", 1.15, null, 3], ["i4", 2.675, 2.335, 1], ["i5", 0.99, 0.89, 7],
    ["i6", 4.49, null, 2], ["i7", 1.005, null, 1], ["i8", 12.3, 9.99, 1], ["i9", 0.07, null, 11], ["i10", 3.33, null, 3],
  ];
  const catalog = new Map(items.map(([id]) => [id, stable(id, id)]));
  const plan: PlanDraft = {
    recipes: [{
      id: "cart", name: "Cart", mealType: "dinner", prepMinutes: 10, kcalPerPortion: 500, difficulty: "novice", cuisine: "bulgarian",
      steps: ["Сварете."],
      // packs × 1 kg per portion, one portion: exactly `packs` 1 kg packs of each item
      ingredients: items.map(([id, , , packs]) => ({ ingredientId: id, quantityPerPortion: packs * 1000, unit: "g" as const })),
    }],
    days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "cart" }] }],
    // An AI may claim anything in its notes; nothing reads a total from it.
    notes: ["TOTAL: 1.00 EUR"],
  };
  const offers = new Map(items.map(([id, price, promo]) => [id, [offer({ ingredientId: id, packSize: 1, price, promoPrice: promo })]]));

  it("sums rounded line costs in integer cents and ignores AI claims", () => {
    const g = buildGroceryList(plan, catalog, offers, 1, "2026-11-03", true);
    expect(g.lines).toHaveLength(10);
    const cents = (n: number) => Math.round(n * 100);
    const expected = items.reduce((s, [, price, promo, packs]) => s + packs * cents(Math.round((promo ?? price) * 100) / 100), 0);
    expect(cents(g.total)).toBe(expected);
    expect(g.total).toBe(expected / 100);
    for (const l of g.lines) expect(Number.isInteger(Math.round(l.cost * 100)) && Math.abs(l.cost * 100 - Math.round(l.cost * 100)) < 1e-6).toBe(true);
    expect(g.total).not.toBe(1);
  });
});

describe("Dietologist: a declared allergy is a hard rejection", () => {
  const peanutButter = stable("peanut_butter", "Фъстъчено масло", { allergens: ["peanuts"] });
  const all = new Map([...ingredients(), [peanutButter.id, peanutButter]]);
  const allowed = new Set(all.keys());
  const recipe = (ids: string[], steps: string[]): PlanDraft => ({
    recipes: [{ id: "r1", name: "Сандвич", mealType: "breakfast", prepMinutes: 5, kcalPerPortion: 400, difficulty: "novice",
      cuisine: "bulgarian", steps, ingredients: ids.map((id) => ({ ingredientId: id, quantityPerPortion: 30, unit: "g" as const })) }],
    days: [{ day: 0, meals: [{ mealType: "breakfast", recipeId: "r1" }] }],
    notes: [],
  });

  it("rejects a peanut ingredient for a peanut allergy", () => {
    const v = validatePlanSafety(recipe(["peanut_butter"], ["Намажете."]), all, allowed, prefs({ allergies: ["peanuts"] }));
    expect(v.some((x) => x.kind === "allergen")).toBe(true);
  });

  it("rejects peanuts that only appear in the recipe text", () => {
    const v = validatePlanSafety(recipe(["rice"], ["Поръсете с печени фъстъци."]), all, allowed, prefs({ allergies: ["peanuts"] }));
    expect(v.map((x) => x.kind)).toContain("allergen_text");
  });

  it("lets the same recipe through without the allergy", () => {
    expect(validatePlanSafety(recipe(["peanut_butter"], ["Намажете."]), all, allowed, prefs())).toEqual([]);
  });
});

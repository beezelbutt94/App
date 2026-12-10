import { describe, expect, it, vi } from "vitest";
import type { Ingredient, Offer, Preferences } from "../src/domain/types.js";

const bread = {
  id: "bread_wholegrain", nameBg: "Пълнозърнест хляб", nameEn: "Wholegrain bread", category: "bakery", baseUnit: "kg",
  perishability: "medium", shelfLifeDays: 4, allergens: ["gluten"], isAnimal: false, isMeat: false, isFish: false, isPork: false,
  kcalPerUnit: 2470, proteinPerUnit: 130, carbsPerUnit: 410, fatPerUnit: 34,
} as Ingredient;
const offer = (productId: string, name: string): Offer => ({
  ingredientId: bread.id, productId, storeId: "s1", chain: "lidl", name, packSize: 0.5, price: 2, promoPrice: null,
  lowQuality: false, qualityScore: null, source: "scraper", validTo: null,
});

vi.mock("../src/planner/data.js", async (importActual) => ({
  ...(await importActual<typeof import("../src/planner/data.js")>()),
  loadStores: async () => [{ id: "s1", chain: "lidl", name: "Lidl", city: "София" }],
  loadIngredients: async () => new Map([[bread.id, bread]]),
  loadOffers: async () => ({
    byIngredient: new Map([[bread.id, [offer("p-nuts", "Пълнозърнест хляб с орехи 500г"), offer("p-plain", "Пълнозърнест хляб 500г")]]]),
    staleChains: [],
  }),
  loadSwapLessons: async () => [],
}));
// The real pack-label check runs; this only records what reaches it.
const gate = vi.hoisted(() => ({ offered: [] as (string | null)[][] }));
vi.mock("../src/planner/labelInventory.js", async (importActual) => {
  const actual = await importActual<typeof import("../src/planner/labelInventory.js")>();
  const reviewedInventory: typeof actual.reviewedInventory = (inputs, ...rest) => {
    gate.offered.push([...inputs.offers.byIngredient.values()].flat().map((o) => o.productId));
    return actual.reviewedInventory(inputs, ...rest);
  };
  return { ...actual, reviewedInventory };
});
const { loadInputs } = await import("../src/planner/generate.js");

const prefs = (allergies: string[]): Preferences => ({
  diet: "omnivore", budgetEur: 80, days: 7, calorieTargetPerAdult: null, adults: 2, children: 0, childrenAges: [],
  allergies, excludedIngredients: [], mealsPerDay: 3, avoidLowQuality: false, allowFromScratch: true, storeIds: ["s1"], locale: "bg",
});

describe("offers a menu is planned from", () => {
  it("leave out products whose names name one of the household's allergens, before the pack-label check", async () => {
    gate.offered.length = 0;
    // No pack label has been reviewed yet (retailLabels.ts), so the household is refused; the product named after
    // its allergen had already been dropped by then.
    await expect(loadInputs(prefs(["nuts"]), "2026-12-07")).rejects.toMatchObject({ status: 409, code: "unverified_product_labels" });
    expect(gate.offered).toEqual([["p-plain"]]);
  });

  it("keep every product for a household without allergies", async () => {
    const inputs = await loadInputs(prefs([]), "2026-12-07");
    expect(inputs.offers.byIngredient.get(bread.id)).toHaveLength(2);
  });
});

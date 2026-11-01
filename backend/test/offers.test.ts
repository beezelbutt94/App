import { describe, expect, it } from "vitest";
import { assembleOffers } from "../src/planner/data.js";
import { allergyNotes, priceNotes } from "../src/planner/generate.js";
import { prefs } from "./fixtures.js";

const stores = [
  { id: "k1", chain: "kaufland", name: "Kaufland Варна", city: "Варна" },
  { id: "l1", chain: "lidl", name: "Lidl Варна", city: "Варна" },
  { id: "b1", chain: "billa", name: "BILLA Варна", city: "Варна" },
];
const row = (ingredient: string, price: number) => ({
  product_id: `p-${ingredient}`, store_id: "k1", chain_code: "kaufland", ingredient_id: ingredient, raw_name: ingredient,
  pack_size: 1, price_eur: price, promo_price_eur: null, loyalty_price_eur: null, is_low_quality: false, quality_score: 70,
  source: "scraper", valid_to: "2026-11-01",
});

describe("offers for stale chains", () => {
  // Production, 1 Nov: Kaufland's scraped prices were still valid but its data was older than 48 h.
  const set = assembleOffers(stores, [row("potatoes", 0.79), row("rice", 2.55)], ["kaufland", "lidl", "billa"], [
    { chain_code: "kaufland", ingredient_id: "potatoes", avg_price_per_unit: 0.9 },
    { chain_code: "kaufland", ingredient_id: "onions", avg_price_per_unit: 0.85 },
    { chain_code: "lidl", ingredient_id: "potatoes", avg_price_per_unit: 1.62 },
  ]);

  it("keeps the real offers that are still valid and fills only the gaps from the baseline", () => {
    expect(set.byIngredient.get("potatoes")!.map((o) => [o.chain, o.source, o.price])).toEqual([
      ["kaufland", "scraper", 0.79], ["lidl", "baseline", 1.62],
    ]);
    expect(set.byIngredient.get("onions")!.map((o) => [o.chain, o.source])).toEqual([["kaufland", "baseline"]]);
    expect(set.staleChains).toEqual(["kaufland", "lidl", "billa"]);
  });

  it("names the chosen stores that have no prices at all", () => {
    expect(set.storesWithoutPrices).toEqual(["BILLA Варна"]);
    expect(priceNotes({ prefs: prefs({ locale: "bg" }), offers: set })).toEqual([
      "Няма цени за: BILLA Варна. Списъкът за пазаруване е само от другите избрани магазини.",
    ]);
    expect(priceNotes({ prefs: prefs(), offers: { ...set, storesWithoutPrices: [] } })).toEqual([]);
  });
});

describe("allergy notes", () => {
  it("reminds households with allergies (or a gluten-free diet) to check labels for traces", () => {
    expect(allergyNotes(prefs({ allergies: ["peanuts", "milk"] }))[0]).toContain("може да съдържа следи");
    expect(allergyNotes(prefs({ diet: "gluten_free", locale: "en" }))[0]).toContain("may contain traces");
    expect(allergyNotes(prefs())).toEqual([]);
  });
});

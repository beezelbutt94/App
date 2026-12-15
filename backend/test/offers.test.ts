import { describe, expect, it } from "vitest";
import { assembleOffers, nationalMedians, REFERENCE_PRICES, staleChainsOf, withEstimates } from "../src/planner/data.js";
import { chooseOffer } from "../src/domain/grocery.js";
import { weighedColumns } from "../src/domain/types.js";
import { allergyNotes, priceNotes } from "../src/planner/generate.js";
import { ingredients, offer, prefs } from "./fixtures.js";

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

  it("buys a stale chain's baseline-priced kg goods by weight and its piece goods by the piece", () => {
    const stale = assembleOffers(stores, [], ["kaufland"], [
      { chain_code: "kaufland", ingredient_id: "rice", avg_price_per_unit: 28 },
      { chain_code: "kaufland", ingredient_id: "eggs", avg_price_per_unit: 0.3 },
    ]);
    const priced = withEstimates(stale, ingredients(), stores);
    // 6 g of a 28 EUR/kg ingredient: the minimum weighed 100 g (2.80 EUR), not a whole kilogram (28 EUR).
    const rice = chooseOffer(0.006, priced.byIngredient.get("rice")!, false, "kg")!;
    expect(rice.offer.source).toBe("baseline");
    expect(rice.packs * rice.offer.price).toBeCloseTo(2.8, 2);
    const eggs = chooseOffer(3, priced.byIngredient.get("eggs")!, false, "pc")!;
    expect(eggs.offer.soldByWeight).toBeFalsy();
    expect(eggs.packs).toBe(3);
  });
});

describe("allergy notes", () => {
  it("reminds households with allergies (or a gluten-free diet) to check labels for traces", () => {
    expect(allergyNotes(prefs({ allergies: ["peanuts", "milk"] }))[0]).toContain("може да съдържа следи");
    expect(allergyNotes(prefs({ diet: "gluten_free", locale: "en" }))[0]).toContain("may contain traces");
    expect(allergyNotes(prefs())).toEqual([]);
  });
});

describe("ingredients without a price in the chosen stores", () => {
  const ing = ingredients();
  const stores = [{ id: "s-metro", chain: "metro", name: "METRO София", city: "София" }];
  const base = new Map([["rice", [offer({ ingredientId: "rice", packSize: 1, price: 1.37, chain: "metro", storeId: "s-metro" })]]]);

  it("puts them on the list at the national median, bought by weight, from a store that has prices", () => {
    const national = nationalMedians([
      { ingredient_id: "potatoes", chain_code: "lidl", avg_price_per_unit: 0.9 },
      { ingredient_id: "potatoes", chain_code: "billa", avg_price_per_unit: 1.3 },
      { ingredient_id: "potatoes", chain_code: "kaufland", avg_price_per_unit: 1.1 },
    ]);
    expect(national.get("potatoes")).toBeCloseTo(1.1);
    const set = withEstimates({ byIngredient: base, staleChains: [], nationalPrices: national }, ing, stores);
    const [potatoes] = set.byIngredient.get("potatoes")!;
    expect(potatoes).toMatchObject({ source: "baseline", price: 1.1, packSize: 1, soldByWeight: true, storeId: "s-metro" });
    expect(set.byIngredient.get("rice")![0]!.source).toBe("kzp_open_data"); // real prices are never replaced
    expect(set.estimatedIngredients).toContain("potatoes");
  });

  it("falls back to a reference price only when no chain has one", () => {
    const set = withEstimates({ byIngredient: base, staleChains: [], nationalPrices: new Map() }, ing, stores);
    expect(set.byIngredient.get("chicken_breast")).toBeUndefined(); // no national price, no reference: still missing
    expect(REFERENCE_PRICES.black_pepper).toBeGreaterThan(0);
  });

  it("labels the line as an approximate price", () => {
    const o = offer({ ingredientId: "potatoes", packSize: 0.65, price: 0.72, source: "baseline", soldByWeight: true });
    expect(weighedColumns(o, "Картофи", "bg").display_name).toBe("Картофи · 650 г (ориентировъчна цена)");
    expect(weighedColumns({ ...o, soldByWeight: false }, "Potatoes", "en").display_name).toBe("Potatoes (approximate price)");
  });

  it("tells the user which items are estimated", () => {
    expect(priceNotes({ prefs: prefs({ locale: "bg" }), offers: { byIngredient: new Map(), staleChains: [] } }, ["Чушки", "Домати"]))
      .toEqual(["Продукти с ориентировъчни цени (2): Чушки, Домати. Цените са приблизителни оценки по базови или референтни стойности, не са потвърдени оферти от магазина."]);
  });
});

describe("stale chains", () => {
  it("counts a chain as stale when none of its prices is valid today, even right after a scrape", () => {
    // One failed night: METRO scraped 30 h ago (within 48 h) but its one-day KZP prices have expired.
    expect(staleChainsOf(["kaufland", "metro", "lidl"], [true, true, false], [row("rice", 1.2)])).toEqual(["metro", "lidl"]);
  });
});

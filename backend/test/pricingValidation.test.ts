import { describe, expect, it } from "vitest";
import { assembleOffers, staleChainsOf, type StoreInfo } from "../src/planner/data.js";

const stores: StoreInfo[] = [{ id: "s1", chain: "kaufland", name: "Kaufland test", city: "Sofia" }];
const offer = (price: unknown, promo: unknown = null) => ({
  chain_code: "kaufland", ingredient_id: "apples", store_id: "s1", product_id: "p1",
  raw_name: "Apples", pack_size: 1, price_eur: price, promo_price_eur: promo,
  loyalty_price_eur: null, source: "scraper", valid_to: null, is_low_quality: false,
  quality_score: 50,
});

describe("price ingestion validation", () => {
  it.each([
    offer(0), offer(-1), offer(null), offer("NaN"),
    { ...offer(2), pack_size: 0 }, { ...offer(2), pack_size: null },
    { ...offer(2), pack_size: Infinity }, offer(2, 3),
    { ...offer(2), loyalty_price_eur: -1 },
  ])("does not mark a chain fresh when its only row cannot price groceries (%j)", row => {
    const stale = staleChainsOf(["kaufland"], [true], [row]);
    expect(stale).toEqual(["kaufland"]);
    const result = assembleOffers(stores, [row], stale,
      [{ ingredient_id: "apples", chain_code: "kaufland", avg_price_per_unit: 2 }]);
    expect(result.byIngredient.get("apples")?.map(item => [item.price, item.source])).toEqual([[2, "baseline"]]);
  });
  it("a usable offer establishes freshness despite other rejected rows", () => {
    expect(staleChainsOf(["kaufland"], [true], [offer(0), offer(2)])).toEqual([]);
    expect(staleChainsOf(["kaufland"], [false], [offer(2)])).toEqual(["kaufland"]);
  });
  it("excludes dish detergent mislabelled as lemons from offers and chain freshness", () => {
    const detergents = [
      "БИО 750МЛ ПР.СЪД.FROSCH ЛИМОН",
      "Препарат за миене на съдове лимон",
    ].map((raw_name) => ({ ...offer(1), ingredient_id: "lemon", raw_name }));
    const lemons = { ...offer(2), product_id: "p2", ingredient_id: "lemon", raw_name: "БИО ЛИМОН 500 Г" };

    expect(staleChainsOf(["kaufland"], [true], detergents)).toEqual(["kaufland"]);
    const result = assembleOffers(stores, [...detergents, lemons], [], []);
    expect(result.byIngredient.get("lemon")?.map((item) => item.productId)).toEqual(["p2"]);
  });

  it("rejects zero, negative, missing and non-finite offer prices", () => {
    const rows = [offer(0), offer(-1), offer(null), offer("NaN")];
    const result = assembleOffers(stores, rows, ["kaufland"], []);
    expect(result.byIngredient.size).toBe(0);
    expect(result.storesWithoutPrices).toEqual(["Kaufland test"]);
  });
  it("does not allow an invalid offer to hide a usable baseline", () => {
    const result = assembleOffers(stores, [offer(0)], ["kaufland"],
      [{ ingredient_id: "apples", chain_code: "kaufland", avg_price_per_unit: 2 }]);
    expect(result.byIngredient.get("apples")?.[0]?.price).toBe(2);
    expect(result.byIngredient.get("apples")?.[0]?.source).toBe("baseline");
  });
  it("rejects impossible discounts and invalid baseline prices", () => {
    const result = assembleOffers(stores, [offer(2, 3)], ["kaufland"],
      [{ ingredient_id: "apples", chain_code: "kaufland", avg_price_per_unit: -1 }]);
    expect(result.byIngredient.size).toBe(0);
  });
});

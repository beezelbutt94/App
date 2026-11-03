import { describe, expect, it } from "vitest";
import { buildCatalogProducts, matchesSpecial, sanitizeCatalogFilters, type ProductRaw, type PriceRaw } from "../lib/catalogModel";

const now = new Date("2026-11-03T12:00:00Z");
const product = (id: string, ingredient_id: string | null = "rice"): ProductRaw => ({
  id, chain_code: "kaufland", external_code: id,
  raw_name: "БИО Веган без глутен ориз 500 г", brand: null, ingredient_id,
  pack_size: 500, pack_unit: "g", quality_score: null,
  is_low_quality: false, image_url: null,
  updated_at: "2026-11-03T10:00:00Z", sold_by_weight: false,
});
const price = (product_id: string, amount: number | string, observed_at: string,
  store_id: string | null = "shop-1", extra: Partial<PriceRaw> = {}): PriceRaw => ({
  product_id, store_id, price_eur: amount, promo_price_eur: null, loyalty_price_eur: null,
  observed_at, valid_from: "2026-10-01", valid_to: null, source: "retailer",
  quarantined: false, ...extra,
});
const ingredients = [{ id: "rice", name_bg: "Ориз", category: "grains" }];

describe("cautious catalogue projection", () => {
  it("confirms recent valid mapped offers without claiming physical inventory", () => {
    const products = buildCatalogProducts([product("p1")], [
      price("p1", 1.89, "2026-11-02T10:00:00Z"),
      price("p1", 1.49, "2026-11-03T10:00:00Z"),
      price("p1", 2.19, "2026-11-03T11:00:00Z", "shop-2"),
    ], ingredients, now);
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({
      confidence: "confirmed", priceEur: 1.49, previousPriceEur: 1.89,
      priceChangedEur: -0.4, availability: "unknown", category: "grains",
    });
    expect(products[0]?.specialTags).toEqual(expect.arrayContaining(["Organic", "Vegan", "Gluten free"]));
    expect(matchesSpecial(products[0]!, "glutenfree")).toBe(true);
  });
  it("never silently converts missing, quarantined, expired or invalid prices into a public value", () => {
    const items = buildCatalogProducts([product("p1")], [
      price("p1", 0, "2026-11-03T09:00:00Z"),
      price("p1", "NaN", "2026-11-03T09:00:00Z"),
      price("p1", 1.1, "2026-11-03T09:00:00Z", null, { quarantined: true }),
      price("p1", 1.7, "2026-11-03T09:00:00Z", null, { valid_to: "2026-11-02" }),
    ], ingredients, now);
    expect(items[0]?.priceEur).toBeNull();
    expect(items[0]?.confidence).toBe("missing");
    expect(items[0]?.missing).toContain("Current price");
    expect(items[0]?.availability).toBe("unknown");
  });
  it("treats missing mapping and stale feed data as tentative", () => {
    const rows = buildCatalogProducts([product("unmapped", null), product("old")], [
      price("unmapped", 1.2, "2026-11-03T09:00:00Z"),
      price("old", 1.2, "2026-10-01T09:00:00Z"),
    ], ingredients, now);
    expect(rows.map((x) => x.confidence)).toEqual(["tentative", "tentative"]);
    expect(rows[0]?.missing).toContain("Ingredient mapping");
  });
  it("does not report an unrelated store price as a historical change", () => {
    const rows = buildCatalogProducts([product("p1")], [
      price("p1", 1.1, "2026-11-03T11:00:00Z", "shop-1"),
      price("p1", 1.8, "2026-11-02T11:00:00Z", "shop-2"),
    ], ingredients, now);
    expect(rows[0]?.priceChangedEur).toBeNull();
  });
  it("flags real offers but does not treat a higher promo or loyalty amount as a discount", () => {
    const [a] = buildCatalogProducts([product("p1")], [
      price("p1", 2, "2026-11-03T11:00:00Z", null,
        { promo_price_eur: 2.5, loyalty_price_eur: 1.5 }),
    ], ingredients, now);
    expect(a?.priceEur).toBe(2);
    expect(a?.loyaltyEur).toBe(1.5);
    expect(a?.specialTags).toContain("Loyalty");
    expect(a?.specialTags).not.toContain("Promotion");
  });
});

describe("server-side catalog query guard", () => {
  it("rejects unknown values and untrusted wildcard/search syntax", () => {
    expect(sanitizeCatalogFilters({ chain: "not-real", category: "fake",
      special: "xml", q: "milk%_)(", page: "-1" }, ["kaufland"], ["grains"]))
      .toEqual({ chain: "all", category: "all", special: "all", query: "milk", page: 1 });
    expect(sanitizeCatalogFilters({ chain: "kaufland", category: "grains",
      special: "organic", page: "2" }, ["kaufland"], ["grains"])).toMatchObject({
      chain: "kaufland", category: "grains", special: "organic", page: 2,
    });
  });
  it("bounds queries and pages", () => {
    expect(sanitizeCatalogFilters({ q: "x".repeat(400), page: "999999999" }, [], []).query).toHaveLength(75);
    expect(sanitizeCatalogFilters({ q: "x", page: "999999999" }, [], []).page).toBe(10000);
  });
});

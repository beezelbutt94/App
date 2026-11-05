import { describe, expect, it } from "vitest";
import { safePromoSnapshot, type PromotionRow } from "../src/domain/promoSnapshot.js";

const row = (change: Partial<PromotionRow> = {}): PromotionRow => ({
  id: 101,
  product_id: "6e5217f4-a242-4f84-acd4-39cde180b12a",
  store_id: "87cd84ef-a421-4a9f-9602-5a76be43fc27",
  valid_from: "2026-11-02",
  valid_to: "2026-11-08",
  observed_at: "2026-11-05T06:00:00Z",
  source: "scraper",
  price_eur: 2.99,
  promo_price_eur: 1.99,
  products: {raw_name: "Кисело мляко 400 g"},
  stores: {name: "Kaufland Варна"},
  ...change,
});
const shops = new Set(["87cd84ef-a421-4a9f-9602-5a76be43fc27"]);

describe("user-scoped offline promotional snapshot", () => {
  it("accepts only a current, lower promotional shelf price for selected stores", () => {
    const result = safePromoSnapshot([row()], "2026-11-05", shops);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "101", title: "Кисело мляко 400 g", store_name: "Kaufland Варна",
      valid_from: "2026-11-02", valid_until: "2026-11-08",
      image_url: null,
    });
  });
  it("rejects other stores, expired periods, malformed dates and fake discounts", () => {
    const bad = [
      row({store_id:"unauthorized"}),row({valid_to:"2026-11-04"}),
      row({valid_from:"2026-11-06"}),row({valid_to:"unknown"}),
      row({promo_price_eur:3}),row({promo_price_eur:0}),row({price_eur:-2}),
      row({products:null}),row({stores:null}),row({id:-1}),row({source:"baseline"}),
    ];
    expect(safePromoSnapshot(bad, "2026-11-05", shops)).toEqual([]);
  });
  it("does not return duplicates or source image URLs", () => {
    const result = safePromoSnapshot([row(),row({promo_price_eur:1.5})],"2026-11-05",shops);
    expect(result).toHaveLength(1);
    expect(result[0]?.image_url).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { chooseOffer } from "../src/domain/grocery.js";
import type { Offer } from "../src/domain/types.js";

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

import { describe, expect, it } from "vitest";
import { classifyBasketPrices, priceSourceLabel, safeEuroAmount } from "../lib/priceProvenance";

describe("shopping basket price provenance", () => {
  it("does not turn absent, malformed, or negative prices into zero euro", () => {
    expect(safeEuroAmount(null)).toBeNull();
    expect(safeEuroAmount("")).toBeNull();
    expect(safeEuroAmount("not-a-number")).toBeNull();
    expect(safeEuroAmount(-1)).toBeNull();
    expect(safeEuroAmount(2.5)).toBe(2.5);
  });
  it("keeps estimated and unknown sources distinct from observed quotes", () => {
    const result = classifyBasketPrices([
      { price_source: "scraper", cost_eur: 2.2 },
      { price_source: "baseline", cost_eur: 3.1 },
      { price_source: "mystery", cost_eur: 1 },
      { price_source: "kzp_open_data", cost_eur: null },
    ]);
    expect(result).toEqual({ observed: 1, estimated: 1, unknown: 2, hasUnverifiedPrices: true });
    expect(priceSourceLabel("baseline")).toBe("Ориентировъчна");
    expect(priceSourceLabel("scraper")).toBe("Наблюдавана");
    expect(priceSourceLabel("kzp_open_data")).toBe("Наблюдавана");
    expect(priceSourceLabel("untrusted")).toBe("Неизвестна");
  });
  it("treats an empty basket as not price verified", () => {
    expect(classifyBasketPrices([]).hasUnverifiedPrices).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { priceCoverage } from "../lib/groceryPriceCoverage";

describe("grocery price disclosure for saved family menus", () => {
  it("distinguishes estimated components and never treats them as confirmed shelf prices", () => {
    const coverage = priceCoverage([
      { cost_eur: 6.24, price_source: "kzp_open_data" },
      { cost_eur: 5.50, price_source: "baseline" },
      { cost_eur: 2.10, price_source: "scraper" },
    ]);
    expect(coverage.estimatedCount).toBe(1);
    expect(coverage.confirmedCount).toBe(2);
    expect(coverage.unknownCount).toBe(0);
    expect(coverage.hasUnverified).toBe(true);
  });

  it("does not classify unknown and invalid prices as confirmed", () => {
    const coverage = priceCoverage([
      { cost_eur: 0, price_source: "unknown" },
      { cost_eur: Number.NaN, price_source: "scraper" },
      { cost_eur: 1, price_source: "baseline" },
    ]);
    expect(coverage.unknownCount).toBe(2);
    expect(coverage.estimatedCount).toBe(1);
    expect(coverage.hasUnverified).toBe(true);
  });
  it("recognizes fully sourced positive prices", () => {
    expect(priceCoverage([{ cost_eur: 3, price_source: "scraper" }]).hasUnverified).toBe(false);
  });
});

import { savedBasketTotal } from "../lib/groceryPriceCoverage";
it("shows only a saved amount that reconciles to every recorded or estimated line", () => {
  const rows = [{cost_eur: 0.1, price_source:"scraper"}, {cost_eur:0.2,price_source:"baseline"}];
  expect(savedBasketTotal(0.3, rows)).toBe(0.3);
  for (const total of [null, "0.30", Number.NaN, 0, 99]) expect(savedBasketTotal(total, rows)).toBeNull();
  expect(savedBasketTotal(0.3, rows, true)).toBeNull();
  expect(savedBasketTotal(0.3, [{cost_eur:0.3,price_source:"other"}])).toBeNull();
  expect(savedBasketTotal(0, [])).toBeNull();
});

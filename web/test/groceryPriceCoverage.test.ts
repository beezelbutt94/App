import { describe, expect, it } from "vitest";
import { priceCoverage, priceTotals, reconciledCost } from "../lib/groceryPriceCoverage";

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

it("separates estimates and suppresses incomplete or inconsistent grand totals", () => {
  const items = [{cost_eur: 1.21, price_source: "scraper"}, {cost_eur: 2.33, price_source: "baseline"}];
  expect(priceTotals(items)).toEqual({recorded: 121, estimated: 233, unknown: 0});
  expect(reconciledCost(items, 3.54)).toBe(3.54);
  expect(reconciledCost(items, 4)).toBeNull();
  expect(reconciledCost([], 0)).toBeNull();
  expect(reconciledCost([...items, {cost_eur: 0, price_source: "unknown"}], 3.54)).toBeNull();
});

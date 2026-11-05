import { describe, expect, it } from "vitest";
import { quantityReview } from "../lib/groceryReview";

const row = (quantity_needed: number, unit: string, packs = 1) => ({
  display_name: "Продукт", quantity_needed, unit, packs,
});

describe("Display-only grocery quantity review", () => {
  it("flags reported unrealistic quantities without changing them", () => {
    expect(quantityReview(row(20, "кг"))).toContain("10 кг");
    expect(quantityReview(row(80, "kg"))).toContain("10 кг");
    expect(quantityReview(row(100, "бр"))).toContain("48");
    expect(quantityReview(row(15000, "г"))).toContain("10 кг");
  });
  it("leaves common household quantities alone", () => {
    expect(quantityReview(row(2, "кг"))).toBeNull();
    expect(quantityReview(row(12, "бр"))).toBeNull();
    expect(quantityReview(row(750, "г"))).toBeNull();
    expect(quantityReview(row(1.5, "л"))).toBeNull();
  });
  it("flags invalid and excessive pack counts", () => {
    expect(quantityReview(row(-1, "кг"))).toContain("Невалидно");
    expect(quantityReview(row(Number.NaN, "бр"))).toContain("Невалидно");
    expect(quantityReview(row(3, "бр", 25))).toContain("опаковки");
  });
  it("does not confuse unknown units with kilograms", () => {
    expect(quantityReview(row(100, "unknown"))).toBeNull();
  });
});

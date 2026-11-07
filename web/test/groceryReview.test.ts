import { describe, expect, it } from "vitest";
import { quantityReview, filterGroceryItems } from "../lib/groceryReview";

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
  it("flags fractional discrete products without altering saved quantities", () => {
    expect(quantityReview(row(1.5, "бр"))).toContain("Цял брой");
    expect(quantityReview(row(2.25, "pc"))).toContain("Цял брой");
    expect(quantityReview(row(6, "бр"))).toBeNull();
  });
  it("flags a historical bulk sack far larger than the needed kilograms", () => {
    const onion = { ...row(2.265, "кг", 1), display_name: "10КГ ЛУК КАЛИБЪР 80–100 ЧУВАЛ" };
    expect(quantityReview(onion)).toContain("разфасовка");
    expect(quantityReview({ ...row(2.265, "кг", 1), display_name: "1КГ ЛУК" })).toBeNull();
    expect(quantityReview({ ...row(2.265, "кг", 1), display_name: "~10КГ ЛУК" })).toBeNull();
  });
  it("does not confuse unknown units with kilograms", () => {
    expect(quantityReview(row(100, "unknown"))).toBeNull();
  });
});

describe("Grocery search and read-only filters", () => {
  const items = [
    { ...row(100, "бр"), display_name: "Яйца", checked: false },
    { ...row(2, "кг"), display_name: "Картофи", checked: true },
    { ...row(3, "кг"), display_name: "Моркови", checked: false },
  ];
  it("searches Bulgarian product names case-insensitively", () => {
    expect(filterGroceryItems(items, { query: "  яй  ", remainingOnly: false, reviewOnly: false })
      .map(x => x.display_name)).toEqual(["Яйца"]);
  });
  it("shows only outstanding purchases and only rows needing review", () => {
    expect(filterGroceryItems(items, { query: "", remainingOnly: true, reviewOnly: false })
      .map(x => x.display_name)).toEqual(["Яйца", "Моркови"]);
    expect(filterGroceryItems(items, { query: "", remainingOnly: false, reviewOnly: true })
      .map(x => x.display_name)).toEqual(["Яйца"]);
  });
  it("combines filters without mutating the source checked flags", () => {
    const original = items.map(x => x.checked);
    const filtered = filterGroceryItems(items, { query: "кар", remainingOnly: true, reviewOnly: false });
    expect(filtered).toEqual([]);
    expect(items.map(x => x.checked)).toEqual(original);
  });
});

import { describe, expect, it } from "vitest";
import { quantityReview, filterGroceryItems } from "../lib/groceryReview";

const row = (quantity_needed: number, unit: string) => ({ name: "Продукт", quantity_needed, unit });

describe("Display-only list amount review", () => {
  it("flags reported unrealistic quantities without changing them", () => {
    expect(quantityReview(row(20, "кг"))).toContain("10 кг");
    expect(quantityReview(row(80, "kg"))).toContain("10 кг");
    expect(quantityReview(row(100, "бр"))).toContain("48");
    expect(quantityReview(row(100, "pc"))).toContain("48");
    expect(quantityReview(row(15000, "г"))).toContain("10 кг");
    expect(quantityReview(row(25, "l"))).toContain("20 литра");
  });
  it("leaves common household quantities alone", () => {
    expect(quantityReview(row(2, "кг"))).toBeNull();
    expect(quantityReview(row(12, "бр"))).toBeNull();
    expect(quantityReview(row(750, "г"))).toBeNull();
    expect(quantityReview(row(1.5, "л"))).toBeNull();
  });
  it("flags invalid amounts", () => {
    expect(quantityReview(row(-1, "кг"))).toContain("Невалидно");
    expect(quantityReview(row(Number.NaN, "бр"))).toContain("Невалидно");
  });
  it("does not confuse unknown units with kilograms", () => {
    expect(quantityReview(row(100, "unknown"))).toBeNull();
  });
});

describe("List search and read-only filters", () => {
  const items = [
    { ...row(100, "бр"), name: "Яйца", checked: false },
    { ...row(2, "кг"), name: "Картофи", checked: true },
    { ...row(3, "кг"), name: "Моркови", checked: false },
  ];
  it("searches Bulgarian ingredient names case-insensitively", () => {
    expect(filterGroceryItems(items, { query: "  яй  ", remainingOnly: false, reviewOnly: false })
      .map(x => x.name)).toEqual(["Яйца"]);
  });
  it("shows only outstanding purchases and only rows needing review", () => {
    expect(filterGroceryItems(items, { query: "", remainingOnly: true, reviewOnly: false })
      .map(x => x.name)).toEqual(["Яйца", "Моркови"]);
    expect(filterGroceryItems(items, { query: "", remainingOnly: false, reviewOnly: true })
      .map(x => x.name)).toEqual(["Яйца"]);
  });
  it("combines filters without mutating the source checked flags", () => {
    const original = items.map(x => x.checked);
    const filtered = filterGroceryItems(items, { query: "кар", remainingOnly: true, reviewOnly: false });
    expect(filtered).toEqual([]);
    expect(items.map(x => x.checked)).toEqual(original);
  });
});

import { describe, expect, it } from "vitest";
import { macrosPerPortion } from "../src/domain/nutrition.js";
import { ING, ingredients } from "./fixtures.js";

describe("macrosPerPortion", () => {
  const withMacros = () => {
    const m = ingredients();
    m.set("chicken_breast", { ...ING.chicken_breast!, proteinPerUnit: 225, carbsPerUnit: 0, fatPerUnit: 26 });
    m.set("rice", { ...ING.rice!, proteinPerUnit: 70, carbsPerUnit: 790, fatPerUnit: 6 });
    m.set("eggs", { ...ING.eggs!, proteinPerUnit: 6.3, carbsPerUnit: 0.4, fatPerUnit: 4.8 });
    return m;
  };

  it("sums grams per base unit over the portion's quantities", () => {
    const macros = macrosPerPortion({ ingredients: [
      { ingredientId: "chicken_breast", quantityPerPortion: 150, unit: "g" },
      { ingredientId: "rice", quantityPerPortion: 80, unit: "g" },
      { ingredientId: "eggs", quantityPerPortion: 1, unit: "pc" },
    ] }, withMacros());
    // 0.15 kg × 225 + 0.08 × 70 + 6.3 = 45.65; carbs 0.08 × 790 + 0.4 = 63.6; fat 3.9 + 0.48 + 4.8 = 9.18
    expect(macros).toEqual({ protein_g: 46, carbs_g: 64, fat_g: 9 });
  });

  it("is null when no ingredient has nutrition data", () => {
    expect(macrosPerPortion({ ingredients: [{ ingredientId: "honey", quantityPerPortion: 20, unit: "g" }] }, ingredients())).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { menuDishNutrition, personalDishNutrition } from "../lib/dishNutrition";

const menuItem = (ingredient_id: string, quantity_per_portion: unknown, unit = "g") =>
  ({ ingredient_id, quantity_per_portion, quantity_household: 9999, unit });

describe("ingredient-derived dish nutrition", () => {
  it("uses the saved per-serving amounts, not the household weight or model calories", () => {
    const dish = menuDishNutrition([menuItem("apples", 150)]);
    expect(dish?.values.energy_kcal?.low).toBe(81);
    expect(dish?.values.fibre?.low).toBeCloseTo(2.1);
    expect(dish?.values.vitamin_c?.low).toBeCloseTo(6.9);
    expect(dish?.values.vitamin_b12?.low).toBe(0);
    expect(dish?.values.folate?.low).toBeCloseTo(4.5);
    expect(dish?.values.vitamin_e?.low).toBeCloseTo(0.285);
  });

  it("converts pieces, volume and book recipe portions using the right dimensions", () => {
    const book = personalDishNutrition([
      { ingredient_id: "eggs", quantity: 2, unit: "pc" },
      { ingredient_id: "sunflower_oil", quantity: 20, unit: "ml" },
    ], 2);
    // One egg at 50 g × 140 kcal/100 g, plus 9.2 g oil × 900 kcal/100 g.
    expect(book?.values.energy_kcal?.low).toBeCloseTo(152.8);
    expect(menuDishNutrition([menuItem("apples", 1, "pc")])).toBeNull();
    expect(menuDishNutrition([menuItem("sunflower_oil", 10, "g")])).toBeNull();
    expect(personalDishNutrition([{ ingredient_id: "apples", quantity: 200, unit: "g" }], null)).toBeNull();
  });

  it("does not display a partial ingredient total as the total for a dish", () => {
    for (const bad of [menuItem("unknown_ingredient", 2), menuItem("apples", null), menuItem("apples", "20"),
      menuItem("apples", -10), menuItem("constructor", 10), menuItem("apples", Number.NaN)]) {
      const dish = menuDishNutrition([menuItem("apples", 100), bad]);
      expect(dish?.values.energy_kcal).toBeUndefined();
      expect(dish?.matched).toBe(1);
      expect(dish?.ingredients).toBe(2);
    }
    expect(menuDishNutrition([])).toBeNull();
  });

  it("preserves detection limits and local manufacturer salt ranges", () => {
    expect(menuDishNutrition([menuItem("tomatoes", 100)])?.values.fat).toMatchObject({ low: 0, high: 0.5, upperLimit: true });
    const shopska = menuDishNutrition([menuItem("white_cheese", 40), menuItem("cucumbers", 100)]);
    expect(shopska?.values.salt?.low).toBeCloseTo(1.212);
    expect(shopska?.values.salt?.high).toBeCloseTo(1.612);
    expect(shopska?.values.vitamin_c).toBeUndefined();
    expect(shopska?.sources.map(s => s.name)).toContain("Маджаров · Краве саламурено сирене ЗНП");
  });

  it("uses compatible USDA total sugar only where Ciqual is missing the field", () => {
    const dish = menuDishNutrition([menuItem("dry_beans", 80)]);
    expect(dish?.values.sugars?.low).toBeCloseTo(1.688);
    expect(dish?.values.carbs?.low).toBeCloseTo(35.12);
    expect(dish?.sources.some(source => source.url.includes("/175202/"))).toBe(true);
    expect(menuDishNutrition([menuItem("baking_powder", 5)])?.values.salt?.low).toBeCloseTo(1.15625);
  });

  it("uses the documented edible range only for the authored bone-in method", () => {
    const legs = [menuItem("chicken_legs", 250)];
    const dish = menuDishNutrition(legs, "lib-chicken-rice-dinner-s2");
    expect(dish?.boneInEstimate).toBe(true);
    expect(dish?.values.energy_kcal?.low).toBeCloseTo(240);
    expect(dish?.values.energy_kcal?.high).toBeCloseTo(388.8);
    expect(menuDishNutrition(legs, "book-chicken-rice")).toBeNull();
    expect(menuDishNutrition(legs, "lib-chicken-rice-unknown")).toBeNull();
  });

  it("does not silently fill salt's unspecified iodine from an unfortified counterpart", () => {
    const dish = menuDishNutrition([menuItem("salt", 3)]);
    expect(dish?.values.salt?.low).toBeCloseTo(2.934);
    expect(dish?.values.iodine).toBeUndefined();
  });
});

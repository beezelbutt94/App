import { describe, expect, it } from "vitest";
import { dietPortions, householdKcalPerDay, householdPortions } from "../src/domain/household.js";
import { macrosPerPortion } from "../src/domain/nutrition.js";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";

describe("nutrition data integrity", () => {
  it("does not present a partly unknown recipe as a complete nutrition estimate", () => {
    const ingredients = catalog();
    ingredients.set("rice", { ...ingredients.get("rice")!, proteinPerUnit: null });
    expect(macrosPerPortion({ ingredients: [
      { ingredientId: "rice", quantityPerPortion: 80, unit: "g" },
      { ingredientId: "chicken_breast", quantityPerPortion: 150, unit: "g" },
    ] }, ingredients)).toBeNull();
  });
});

describe("adult calorie targets and child portions", () => {
  it("does not reduce children's reference food allowance when adults select fewer calories", () => {
    // Ages from three up share the family dishes; younger children have their own menu and no family portion.
    const family = prefs({ adults: 2, children: 2, childrenAges: [5, 3] });
    const low = { ...family, calorieTargetPerAdult: 1500 };
    const high = { ...family, calorieTargetPerAdult: 2800 };
    // Existing reference child portions: 0.6 + 0.4 of a 2200-kcal adult reference.
    const childReference = 2200;
    expect(householdKcalPerDay(low) - 2 * 1500).toBeCloseTo(childReference, 0);
    expect(householdKcalPerDay(high) - 2 * 2800).toBeCloseTo(childReference, 0);
    expect((householdPortions(low) - 2) * 1500).toBeCloseTo(childReference, 0);
  });

  it("uses the same adult calorie basis for mixed-diet children's add-ons", () => {
    const family = prefs({ adults: 2, children: 1, childrenAges: [5], calorieTargetPerAdult: 1500,
      dietGroups: [{ diet: "vegan", adults: 0, children: 1, childrenAges: [5] }] });
    const vegan = dietPortions(family).find((g) => g.diet === "vegan")!;
    expect(vegan.portions * 1500).toBeCloseTo(1320, 0);
    expect(dietPortions(family).reduce((n, g) => n + g.portions, 0)).toBeCloseTo(householdPortions(family), 4);
  });
});

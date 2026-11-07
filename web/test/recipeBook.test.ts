import { describe, expect, it } from "vitest";
import { normalizeOperationalTags, parsePersonalRecipeExtras } from "../lib/recipeBook";

describe("recipe book operations", () => {
  it("normalizes known preference tags, rejects untrusted dietary/allergen safety claims", () => {
    expect(normalizeOperationalTags(["bulgarian","breakfast","quick","gluten_free","vegetarian","tofu"])).toEqual(["breakfast","bulgarian","quick","tofu","vegetarian"]);
  });
  it("defaults servings and preparation time and rejects unrealistic values", () => {
    const valid = new FormData();
    expect(parsePersonalRecipeExtras(valid)).toEqual({prep_minutes:0,servings:1});
    valid.set("prep_minutes","25"); valid.set("servings","4");
    expect(parsePersonalRecipeExtras(valid)).toEqual({prep_minutes:25,servings:4});
    valid.set("servings","200");
    expect(parsePersonalRecipeExtras(valid)).toBeNull();
    valid.set("servings","1"); valid.set("prep_minutes","-2");
    expect(parsePersonalRecipeExtras(valid)).toBeNull();
  });
});

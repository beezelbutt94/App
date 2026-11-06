import { describe, expect, it } from "vitest";
import { exclusionReason } from "../src/domain/safety.js";
import { ING, prefs } from "./fixtures.js";

const tofu = { ...ING.potatoes!, id: "tofu", nameEn: "Tofu", nameBg: "Тофу", allergens: ["soy"] };

describe("explicit food preferences", () => {
  it("excludes tofu when it has not been requested", () => {
    expect(exclusionReason(tofu, prefs())).toBe("excluded_by_default");
  });
  it("allows explicitly selected tofu but not when soy-allergic", () => {
    expect(exclusionReason(tofu, prefs({ preferredIngredients: ["tofu"] }))).toBeNull();
    expect(exclusionReason(tofu, prefs({ preferredIngredients: ["tofu"], allergies: ["soy"] }))).toBe("allergen:soy");
  });
  it("leaves other foods available with an empty preferred list", () => {
    expect(exclusionReason(ING.potatoes!, prefs({ preferredIngredients: [] }))).toBeNull();
  });
});
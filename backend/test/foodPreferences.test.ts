import { describe, expect, it } from "vitest";
import { exclusionReason } from "../src/domain/safety.js";
import { ING, prefs } from "./fixtures.js";

describe("explicit food preferences", () => {
  it("excludes tofu when it has not been requested", () => {
    expect(exclusionReason(ING.tofu!, prefs())).toBe("excluded_by_default");
  });
  it("allows explicitly selected tofu but not when soy-allergic", () => {
    expect(exclusionReason(ING.tofu!, prefs({ preferredIngredients: ["tofu"] }))).toBeNull();
    expect(exclusionReason(ING.tofu!, prefs({ preferredIngredients: ["tofu"], allergies: ["soy"] }))).toBe("allergen:soy");
  });
  it("leaves other foods available with an empty preferred list", () => {
    expect(exclusionReason(ING.potatoes!, prefs({ preferredIngredients: [] }))).toBeNull();
  });
});
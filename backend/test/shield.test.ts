/**
 * Operation Shield dry run: a declared allergy is a hard rejection whatever the AI proposes.
 */
import { describe, expect, it } from "vitest";
import { validatePlanSafety } from "../src/domain/safety.js";
import type { Ingredient, PlanDraft } from "../src/domain/types.js";
import { ING, ingredients, prefs } from "./fixtures.js";

const stable = (id: string, nameBg: string, extra: Partial<Ingredient> = {}): Ingredient => ({
  ...ING.rice!, id, nameEn: id, nameBg, perishability: "stable", shelfLifeDays: 365, allergens: [], ...extra,
});

describe("Dietologist: a declared allergy is a hard rejection", () => {
  const peanutButter = stable("peanut_butter", "Фъстъчено масло", { allergens: ["peanuts"] });
  const all = new Map([...ingredients(), [peanutButter.id, peanutButter]]);
  const allowed = new Set(all.keys());
  const recipe = (ids: string[], steps: string[]): PlanDraft => ({
    recipes: [{ id: "r1", name: "Сандвич", mealType: "breakfast", prepMinutes: 5, kcalPerPortion: 400, difficulty: "novice",
      cuisine: "bulgarian", steps, ingredients: ids.map((id) => ({ ingredientId: id, quantityPerPortion: 30, unit: "g" as const })) }],
    days: [{ day: 0, meals: [{ mealType: "breakfast", recipeId: "r1" }] }],
    notes: [],
  });

  it("rejects a peanut ingredient for a peanut allergy", () => {
    const v = validatePlanSafety(recipe(["peanut_butter"], ["Намажете."]), all, allowed, prefs({ allergies: ["peanuts"] }));
    expect(v.some((x) => x.kind === "allergen")).toBe(true);
  });

  it("rejects peanuts that only appear in the recipe text", () => {
    const v = validatePlanSafety(recipe(["rice"], ["Поръсете с печени фъстъци."]), all, allowed, prefs({ allergies: ["peanuts"] }));
    expect(v.map((x) => x.kind)).toContain("allergen_text");
  });

  it("lets the same recipe through without the allergy", () => {
    expect(validatePlanSafety(recipe(["peanut_butter"], ["Намажете."]), all, allowed, prefs())).toEqual([]);
  });
});

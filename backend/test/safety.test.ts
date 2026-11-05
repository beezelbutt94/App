import { describe, expect, it } from "vitest";
import { exclusionReason, findAllergenWords, normalizeProduceCounts, validatePlanSafety } from "../src/domain/safety.js";
import type { PlanDraft } from "../src/domain/types.js";
import { ING, ingredients, prefs } from "./fixtures.js";

const plan = (ids: string[], steps = ["Сварете."]): PlanDraft => ({
  recipes: [{ id: "r1", name: "Ястие", mealType: "dinner", prepMinutes: 20, kcalPerPortion: 500, difficulty: "moderate" as const, cuisine: "bulgarian" as const, steps,
    ingredients: ids.map((id) => ({ ingredientId: id, quantityPerPortion: 100, unit: ING[id]?.baseUnit === "pc" ? "pc" : "g" })) }],
  days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "r1" }] }],
  notes: [],
});

describe("allergy safety net", () => {
  const all = ingredients();
  const allowed = new Set(all.keys());

  it("rejects a recipe containing a declared allergen even if the AI allowed it", () => {
    const v = validatePlanSafety(plan(["white_cheese", "potatoes"]), all, allowed, prefs({ allergies: ["milk"] }));
    expect(v.some((x) => x.kind === "allergen" && x.detail.includes("white_cheese"))).toBe(true);
  });

  it("rejects allergens that only appear in the recipe text", () => {
    const v = validatePlanSafety(plan(["potatoes"], ["Поръсете с настъргано сирене."]), all, allowed, prefs({ allergies: ["milk"] }));
    expect(v.map((x) => x.kind)).toContain("allergen_text");
  });

  it("rejects ingredients outside the allowed list", () => {
    const v = validatePlanSafety(plan(["potatoes"]), all, new Set(["rice"]), prefs());
    expect(v[0]?.kind).toBe("unknown_ingredient");
  });

  it("treats a gluten-free diet as a gluten allergy", () => {
    const v = validatePlanSafety(plan(["flour"]), all, allowed, prefs({ diet: "gluten_free" }));
    expect(v.some((x) => x.detail.includes("flour"))).toBe(true);
  });

  it("passes a clean plan", () => {
    expect(validatePlanSafety(plan(["potatoes", "rice"]), all, allowed, prefs({ allergies: ["milk", "eggs"] }))).toEqual([]);
  });

  it("matches keywords at word starts only", () => {
    expect(findAllergenWords("Пилешки крака с ориз", ["crustaceans"])).toEqual([]);
    expect(findAllergenWords("Салата с раци", ["crustaceans"])).toHaveLength(1);
    expect(findAllergenWords("Spaghetti with BUTTER", ["milk", "gluten"]).map((h) => h.allergen).sort()).toEqual(["gluten", "milk"]);
  });
});

describe("diet and child-safety exclusions", () => {
  it("applies diets", () => {
    expect(exclusionReason(ING.chicken_breast!, prefs({ diet: "vegetarian" }))).toBe("diet:vegetarian");
    expect(exclusionReason(ING.eggs!, prefs({ diet: "vegan" }))).toBe("diet:vegan");
    expect(exclusionReason(ING.honey!, prefs({ diet: "vegan" }))).toBe("diet:vegan");
    expect(exclusionReason(ING.pork_mince!, prefs({ diet: "halal" }))).toBe("diet:halal");
    expect(exclusionReason(ING.chicken_breast!, prefs({ diet: "halal" }))).toBeNull();
  });

  it("excludes honey for babies and respects dislikes", () => {
    expect(exclusionReason(ING.honey!, prefs({ children: 1, childrenAges: [0] }))).toBe("child_safety:honey_under_1");
    expect(exclusionReason(ING.potatoes!, prefs({ excludedIngredients: ["картоф"] }))).toBe("excluded_by_user");
  });
});


describe("counted produce and diet add-ons", () => {
  it("converts medium potatoes to approximate grams but preserves eggs as pieces", () => {
    const draft = plan(["potatoes", "eggs"]);
    draft.recipes[0]!.ingredients = [
      { ingredientId: "potatoes", quantityPerPortion: 3, unit: "pc" },
      { ingredientId: "eggs", quantityPerPortion: 2, unit: "pc" },
    ];
    const normalized = normalizeProduceCounts(draft);
    expect(normalized.recipes[0]?.ingredients).toEqual([
      { ingredientId: "potatoes", quantityPerPortion: 540, unit: "g" },
      { ingredientId: "eggs", quantityPerPortion: 2, unit: "pc" },
    ]);
    expect(normalized.notes.join(" ")).toContain("potatoes ≈ 180 г/бр.");
    expect(normalized.recipes[0]?.ingredients[1]?.quantityPerPortion).toBe(2);
    expect(validatePlanSafety(normalized, ingredients(), new Set(ingredients().keys()), prefs())).toEqual([]);
  });

  it("rejects an invalid unit in a diet-specific side dish", () => {
    const draft = plan(["rice"]);
    draft.recipes[0]!.addOns = [{
      diet: "omnivore", portions: 1, note: "Side",
      ingredients: [{ ingredientId: "eggs", quantityPerPortion: 100, unit: "g" }],
    }];
    const issues = validatePlanSafety(draft, ingredients(), new Set(ingredients().keys()), prefs());
    expect(issues.some((issue) => issue.kind === "unit" && issue.detail.includes("eggs"))).toBe(true);
  });

  it("rejects unknown count-based vegetables instead of inventing a conversion", () => {
    const draft = plan(["rice"]);
    draft.recipes[0]!.ingredients = [{ ingredientId: "rice", quantityPerPortion: 1, unit: "pc" }];
    const normalized = normalizeProduceCounts(draft);
    const issues = validatePlanSafety(normalized, ingredients(), new Set(ingredients().keys()), prefs());
    expect(issues.some((issue) => issue.kind === "unit")).toBe(true);
  });
});

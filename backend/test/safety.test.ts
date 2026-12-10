import { describe, expect, it } from "vitest";
import { exclusionReason, findAllergenWords, validatePlanSafety } from "../src/domain/safety.js";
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

describe("explicit tofu consent", () => {
  const tofu = { ...ING.potatoes!, id: "tofu", nameBg: "Тофу", nameEn: "Tofu", allergens: ["soy"] };
  it.each(["omnivore", "vegetarian", "vegan", "pescatarian", "keto", "low_carb", "halal", "gluten_free", "high_protein"] as const)(
    "requires explicit opt-in for %s, and never overrides an allergy or exclusion", (diet) => {
      for (const allowTofu of [undefined, false]) {
        expect(exclusionReason(tofu, prefs({ diet, allowTofu }))).toBe("excluded_by_default");
      }
      expect(exclusionReason(tofu, prefs({ diet, allowTofu: true }))).toBeNull();
      expect(exclusionReason(tofu, prefs({ diet, allowTofu: true, allergies: ["soy"] }))).toBe("allergen:soy");
      expect(exclusionReason(tofu, prefs({ diet, allowTofu: true, excludedIngredients: ["тофу"] }))).toBe("excluded_by_user");
    },
  );
  it.each(["vegan", "vegetarian"] as const)("rechecks %s final output even if an earlier allow-list includes tofu", (diet) => {
    const all = new Map([...ingredients(), ["tofu", tofu] as const]);
    const result = validatePlanSafety(plan(["tofu"]), all, new Set(all.keys()), prefs({ diet, allowTofu: false }));
    expect(result).toContainEqual(expect.objectContaining({ kind: "excluded", detail: "tofu (excluded_by_default)" }));
  });
  it("does not let a mixed-household add-on bypass tofu opt-out", () => {
    const all = new Map([...ingredients(), ["tofu", tofu] as const]);
    const draft = plan(["potatoes"]);
    draft.recipes[0]!.addOns = [{ diet: "vegetarian", portions: 1, note: "Тофу", ingredients: [
      { ingredientId: "tofu", quantityPerPortion: 100, unit: "g" },
    ] }];
    const result = validatePlanSafety(draft, all, new Set(all.keys()), prefs({ adults: 2, allowTofu: false,
      dietGroups: [{ diet: "omnivore", adults: 1, children: 0 }, { diet: "vegetarian", adults: 1, children: 0 }] }));
    expect(result.some(v => v.kind === "excluded" && v.detail.includes("tofu"))).toBe(true);
  });
  it("honors explicit tofu exclusion in vegan preferences", () => {
    expect(exclusionReason(tofu, prefs({ diet: "vegan", excludedIngredients: ["тофу"] }))).toBe("excluded_by_user");
  });
});


describe("household food exclusions in the final menu", () => {
  const mushrooms = { ...ING.potatoes!, id: "mushrooms", nameEn: "Mushrooms", nameBg: "Гъби", aliases: ["печурки"] };
  const all = new Map([...ingredients(), [mushrooms.id, mushrooms] as const]);
  const allowed = new Set(all.keys());

  it("uses a saved retail alias for both ingredients and recipe text in the other language", () => {
    const settings = prefs({ excludedIngredients: ["  ПЕЧУРКИ "] });
    expect(exclusionReason(mushrooms, settings)).toBe("excluded_by_user");
    const draft = plan(["potatoes"], ["Serve with mushroom sauce."]);
    expect(validatePlanSafety(draft, all, allowed, settings)).toContainEqual(
      expect.objectContaining({ kind: "excluded", recipeId: "r1" }));
  });

  it("checks custom phrases in titles and add-on notes even outside the catalog", () => {
    const draft = plan(["potatoes"]);
    draft.recipes[0]!.name = "Картофи с люта чушка";
    draft.recipes[0]!.addOns = [{ diet: "omnivore", portions: 1, ingredients: [], note: "Гарнирайте с босилека." }];
    for (const phrase of ["люта чушка", "босилек"]) {
      expect(validatePlanSafety(draft, all, allowed, prefs({ excludedIngredients: [phrase] })))
        .toContainEqual(expect.objectContaining({ kind: "excluded", recipeId: "r1" }));
    }
    expect(validatePlanSafety(draft, all, allowed, prefs())).toEqual([]);
  });

  it("keeps checked child exclusions in the instructions while respecting word boundaries", () => {
    const settings = prefs({ childDislikes: ["mushrooms"], excludedIngredients: ["лук", "ham"] });
    expect(validatePlanSafety(plan(["potatoes"], ["Поднесете с печурките."]), all, allowed, settings))
      .toContainEqual(expect.objectContaining({ kind: "excluded" }));
    expect(validatePlanSafety(plan(["potatoes"], ["Луканка и champagne vinegar."]), all, allowed, settings)).toEqual([]);
  });
});

it("detects tofu in instructions without relying on a catalogue row", () => {
  const all = ingredients();
  for (const garnish of ["тофуто", "tofu", "bean curd"]) {
    expect(validatePlanSafety(plan(["potatoes"], [garnish]), all, new Set(all.keys()),
      prefs({ diet: "vegan" })).some(v => v.kind === "excluded")).toBe(true);
  }
});

import { describe, expect, it } from "vitest";
import { bookRecipe, type BookEntry } from "../src/domain/bookRecipe.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";

const CATALOG = catalog();
const entry = (change: Partial<BookEntry> = {}): BookEntry => ({
  id: "11111111-1111-4111-8111-111111111111", title: "Пиле с ориз", servings: 4,
  ingredients_json: [{ ingredient_id: "chicken_breast", quantity: 600, unit: "g" }, { ingredient_id: "rice", quantity: 300, unit: "g" },
    { ingredient_id: "eggs", quantity: 2, unit: "pc" }],
  ingredients_text: "600 г пилешко филе\n300 г ориз\n2 бр. яйца", instructions_text: "Сварете ориза.\nИзпечете пилето.", ...change,
});
const build = (e: BookEntry, p = prefs()) => bookRecipe(e, "dinner", "book-1", CATALOG, p);

describe("a recipe from the user's book in the menu", () => {
  it("becomes a per-portion menu recipe in catalogue units", () => {
    const result = build(entry());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.recipe).toMatchObject({ id: "book-1", name: "Пиле с ориз", mealType: "dinner", steps: ["Сварете ориза.", "Изпечете пилето."] });
    expect(result.recipe.ingredients).toEqual([
      { ingredientId: "chicken_breast", quantityPerPortion: 150, unit: "g" },
      { ingredientId: "rice", quantityPerPortion: 75, unit: "g" },
      { ingredientId: "eggs", quantityPerPortion: 0.5, unit: "pc" },
    ]);
    expect(result.recipe.kcalPerPortion).toBeGreaterThan(300);
  });

  it("refuses unknown ids, wrong units, absurd amounts, duplicates and missing portions", () => {
    const bad = (ingredients_json: unknown, servings: number | null = 4) => build(entry({ ingredients_json, servings }));
    expect(bad([{ ingredient_id: "unicorn", quantity: 100, unit: "g" }]).ok).toBe(false);
    expect(bad([{ ingredient_id: "rice", quantity: 1, unit: "kg" }]).ok).toBe(false);
    expect(bad([{ ingredient_id: "eggs", quantity: 100, unit: "g" }]).ok).toBe(false);
    expect(bad([{ ingredient_id: "rice", quantity: 9000, unit: "g" }]).ok).toBe(false);
    expect(bad([{ ingredient_id: "rice", quantity: -5, unit: "g" }]).ok).toBe(false);
    expect(bad([{ ingredient_id: "rice", quantity: 100, unit: "g" }, { ingredient_id: "rice", quantity: 100, unit: "g" }]).ok).toBe(false);
    expect(bad(null).ok).toBe(false);
    expect(bad("[]").ok).toBe(false);
    expect(bad([{ ingredient_id: "rice", quantity: 100, unit: "g" }], null).ok).toBe(false);
    expect(bad([{ ingredient_id: "rice", quantity: 100, unit: "g" }], 0).ok).toBe(false);
  });

  it("rules a recipe out when its text names one of the household's allergens", () => {
    const peanut = entry({ instructions_text: "Намажете с фъстъчено масло." });
    expect(build(peanut, prefs({ allergies: ["peanuts"] }))).toMatchObject({ ok: false });
    expect(build(peanut, prefs()).ok).toBe(true);
    // A gluten-free diet counts as a gluten allergy for the text check too.
    expect(build(entry({ title: "Пиле с паста" }), prefs({ diet: "gluten_free" })).ok).toBe(false);
  });

  it("is then held to the household's allergies and diet like any menu recipe", () => {
    const result = build(entry());
    if (!result.ok) throw new Error("expected a recipe");
    const all = new Set(CATALOG.keys());
    expect(validatePlanSafety({ recipes: [result.recipe], days: [], notes: [] }, CATALOG, all, prefs({ allergies: ["eggs"] }))
      .map((v) => v.kind)).toContain("allergen");
    expect(validatePlanSafety({ recipes: [result.recipe], days: [], notes: [] }, CATALOG, all, prefs({ diet: "vegetarian" }))
      .map((v) => v.kind)).toContain("diet");
    expect(validatePlanSafety({ recipes: [result.recipe], days: [], notes: [] }, CATALOG, all, prefs())).toEqual([]);
  });
});

it("honors a household exclusion in the raw text lost during personal recipe conversion", () => {
  const raw = entry({ ingredients_text: "ориз и каперси" });
  expect(build(raw, prefs({ excludedIngredients: ["каперси"] })).ok).toBe(false);
  expect(build(raw, prefs()).ok).toBe(true);
});

import { describe, expect, it } from "vitest";
import { ALL_RECIPES, planFromLibrary } from "../src/library/planner.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import { catalog, libraryInputs } from "./catalog.js";
import { prefs } from "./fixtures.js";

// Every test here plans whole weeks; a busy CI machine needs more than the 5 s default.
const WEEK_TIMEOUT = 30_000;
const VEGETABLES = new Set(["carrots", "cabbage", "tomatoes", "canned_tomatoes", "tomato_passata", "peppers", "spinach", "frozen_spinach", "frozen_peas", "frozen_mixed_veg", "zucchini", "pumpkin", "cucumbers", "lettuce", "mushrooms", "leeks"]);
const CATALOG = catalog();
const proteinOf = (name: string) => ALL_RECIPES.find((r) => r.name.bg === name)!.protein;

describe("balanced weekly menus", { timeout: WEEK_TIMEOUT }, () => {
  it.each(["balance", "family", "weekly"])("keeps the food groups in balance with seed %s", (seed) => {
    const p = prefs();
    const inp = libraryInputs(p, "2026-11-02", CATALOG);
    const result = planFromLibrary(inp, seed);
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.list.late).toEqual([]);
    expect(validatePlanSafety(result.plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    const groups = new Map<string, number>();
    for (const day of result.plan.days) {
      let vegetables = 0;
      for (const meal of day.meals) {
        const recipe = result.plan.recipes.find((r) => r.id === meal.recipeId)!;
        vegetables += recipe.ingredients.reduce((s, x) => s + (VEGETABLES.has(x.ingredientId) ? x.quantityPerPortion : 0), 0);
        if (meal.mealType === "breakfast") continue;
        const protein = proteinOf(recipe.name);
        const group = ["chicken", "turkey"].includes(protein) ? "poultry" : ["pork", "beef", "mince"].includes(protein) ? "red_meat" : protein;
        groups.set(group, (groups.get(group) ?? 0) + 1);
      }
      expect(vegetables, `day ${day.day + 1}`).toBeGreaterThanOrEqual(150);
    }
    expect(Math.max(...groups.values())).toBeLessThanOrEqual(7);
    expect(groups.size).toBeGreaterThanOrEqual(3);
  });
});

it("says so when a household's exclusions leave the vegetable goals out of reach", { timeout: WEEK_TIMEOUT }, () => {
  const p = prefs({ locale: "en", excludedIngredients: ["tomatoes", "peppers", "carrots", "cabbage", "cucumbers", "zucchini",
    "spinach", "peas", "mushrooms", "leeks", "lettuce", "pumpkin"] });
  const result = planFromLibrary(libraryInputs(p, "2026-11-02", CATALOG), "balance");
  if (!result.ok) throw new Error(result.problems.join("; "));
  expect(result.plan.days.every((d) => d.meals.length === 3)).toBe(true);
  expect(result.plan.notes.join(" ")).toContain("not all variety and vegetable goals were met");
});

describe("reported family menu: two adults, children aged five and one", { timeout: WEEK_TIMEOUT }, () => {
  it("balances the family menu", () => {
    const p = prefs({ adults: 2, children: 2, childrenAges: [5, 1], allergies: [] });
    const inp = libraryInputs(p, "2026-11-02", CATALOG);
    const result = planFromLibrary(inp, "reported-family");
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.list.late).toEqual([]);
    expect(validatePlanSafety(result.plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    let potatoMains = 0;
    const groups = new Set<string>();
    for (const day of result.plan.days) {
      let vegetables = 0;
      for (const meal of day.meals) {
        const recipe = result.plan.recipes.find((r) => r.id === meal.recipeId)!;
        vegetables += recipe.ingredients.reduce((s, x) => s + (VEGETABLES.has(x.ingredientId) ? x.quantityPerPortion : 0), 0);
        if (meal.mealType === "breakfast") continue;
        groups.add(proteinOf(recipe.name));
        if (recipe.ingredients.some((x) => x.ingredientId === "potatoes")) potatoMains++;
      }
      expect(vegetables, `day ${day.day + 1}`).toBeGreaterThanOrEqual(150);
    }
    expect(groups.size).toBeGreaterThanOrEqual(4);
    expect(potatoMains).toBeLessThanOrEqual(7);
  });
});

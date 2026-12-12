import { describe, expect, it } from "vitest";
import { planFromLibrary } from "../src/library/planner.js";
import { LIBRARY } from "../src/library/recipes.js";
import { checkFeasibility } from "../src/planner/generate.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import { BASELINE_COVERAGE } from "./baselines.js";
import { catalog, catalogOffers, estimatedOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

// Every test here plans whole weeks; a busy CI machine needs more than the 5 s default.
const WEEK_TIMEOUT = 30_000;
const VEGETABLES = new Set(["carrots", "cabbage", "tomatoes", "canned_tomatoes", "tomato_passata", "peppers", "spinach", "frozen_spinach", "frozen_peas", "frozen_mixed_veg", "zucchini", "pumpkin", "cucumbers", "lettuce", "mushrooms", "leeks"]);

describe("balanced weekly menus", { timeout: WEEK_TIMEOUT }, () => {
  it.each([90, 150].flatMap((budget) => ["balance", "family", "weekly"].map((seed) => [budget, seed] as const)))("uses a %s EUR budget for food-group balance with seed %s", (budgetEur, seed) => {
    const p = prefs({ budgetEur });
    const ingredients = catalog(), offers = catalogOffers();
    const input = { prefs: p, startDate: "2026-11-02", stores: [], ingredients, offers: { byIngredient: offers, staleChains: [] } };
    const { prices, allowed } = checkFeasibility(input);
    const allowedIds = new Set(allowed.map((i) => i.id));
    const result = planFromLibrary({ ...input, prices, allowedIds, offersByIngredient: offers }, seed);
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.grocery.total).toBeLessThanOrEqual(budgetEur);
    expect(result.grocery.missing).toEqual([]);
    expect(result.grocery.late).toEqual([]);
    expect(validatePlanSafety(result.plan, ingredients, allowedIds, p)).toEqual([]);
    const groups = new Map<string, number>();
    for (const day of result.plan.days) {
      let vegetables = 0;
      for (const meal of day.meals) {
        const recipe = result.plan.recipes.find((r) => r.id === meal.recipeId)!;
        vegetables += recipe.ingredients.reduce((s, x) => s + (VEGETABLES.has(x.ingredientId) ? x.quantityPerPortion : 0), 0);
        if (meal.mealType === "breakfast") continue;
        const protein = LIBRARY.find((r) => r.name.bg === recipe.name)!.protein;
        const group = ["chicken", "turkey"].includes(protein) ? "poultry" : ["pork", "beef", "mince"].includes(protein) ? "red_meat" : protein;
        groups.set(group, (groups.get(group) ?? 0) + 1);
      }
      expect(vegetables, `day ${day.day + 1}`).toBeGreaterThanOrEqual(150);
    }
    expect(Math.max(...groups.values())).toBeLessThanOrEqual(7);
    expect(groups.size).toBeGreaterThanOrEqual(3);
  });
});

it("explains the remaining balance limitations of a tight budget without overspending", { timeout: WEEK_TIMEOUT }, () => {
  const p = prefs({ budgetEur: 55, locale: "en" });
  const ingredients = catalog(), offers = catalogOffers();
  const input = { prefs: p, startDate: "2026-11-02", stores: [], ingredients, offers: { byIngredient: offers, staleChains: [] } };
  const { prices, allowed } = checkFeasibility(input);
  const result = planFromLibrary({ ...input, prices, allowedIds: new Set(allowed.map((i) => i.id)), offersByIngredient: offers }, "balance");
  if (!result.ok) throw new Error(result.problems.join("; "));
  expect(result.grocery.total).toBeLessThanOrEqual(55);
  expect(result.plan.days.every((d) => d.meals.length === 3)).toBe(true);
  expect(result.plan.notes.join(" ")).toContain("not all variety and vegetable goals were met");
});


describe("reported family menu: 300 EUR, two adults, children aged five and one", { timeout: WEEK_TIMEOUT }, () => {
  it.each(["full", "lidl"])("balances the family menu with %s store coverage", (coverage) => {
    const p = prefs({ budgetEur: 300, adults: 2, children: 2, childrenAges: [5, 1], allergies: [] });
    const ingredients = catalog();
    const offers = coverage === "full" ? catalogOffers() : estimatedOffers(BASELINE_COVERAGE.lidl!);
    const input = { prefs: p, startDate: "2026-11-02", stores: [], ingredients, offers: { byIngredient: offers, staleChains: [] } };
    const { prices, allowed } = checkFeasibility(input);
    const allowedIds = new Set(allowed.map((i) => i.id));
    const result = planFromLibrary({ ...input, prices, allowedIds, offersByIngredient: offers }, "reported-family");
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.grocery.total).toBeLessThanOrEqual(300);
    expect(result.grocery.missing).toEqual([]);
    expect(result.grocery.late).toEqual([]);
    expect(validatePlanSafety(result.plan, ingredients, allowedIds, p)).toEqual([]);
    let potatoMains = 0;
    const groups = new Set<string>();
    for (const day of result.plan.days) {
      let vegetables = 0;
      for (const meal of day.meals) {
        const recipe = result.plan.recipes.find((r) => r.id === meal.recipeId)!;
        vegetables += recipe.ingredients.reduce((s, x) => s + (VEGETABLES.has(x.ingredientId) ? x.quantityPerPortion : 0), 0);
        if (meal.mealType === "breakfast") continue;
        const lib = LIBRARY.find((r) => r.name.bg === recipe.name)!;
        groups.add(lib.protein);
        if (recipe.ingredients.some((x) => x.ingredientId === "potatoes")) potatoMains++;
      }
      expect(vegetables, `day ${day.day + 1}`).toBeGreaterThanOrEqual(150);
    }
    expect(groups.size).toBeGreaterThanOrEqual(4);
    expect(potatoMains).toBeLessThanOrEqual(7);
  });
});

import { afterEach, expect, it, vi } from "vitest";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";
import { buildIngredientList, SAME_WRITTEN_AMOUNT } from "../src/domain/grocery.js";
import { eggQuantityProblems } from "../src/domain/planningQuality.js";
import { householdPortions, menuPortions } from "../src/domain/household.js";

// Exercise the production generation seam with the real library and catalogue. No AI or database calls.
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

const ENV = {
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
  PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20), PLANNER: "library",
};

it("varies separate menu requests, reproduces the same menu id, and lists enough for every meal", async () => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
  const { generatePlan } = await import("../src/planner/generate.js");
  const ingredients = catalog();
  const inputs = { prefs: prefs(), startDate: "2026-11-02", ingredients };
  const signatures = new Set<string>();
  for (const menuId of Array.from({ length: 10 }, (_, i) => `request-${i + 1}`)) {
    const result = await generatePlan(inputs, new Map(), { menuId });
    expect(result.source).toBe("library");
    if (menuId === "request-1") expect((await generatePlan(inputs, new Map(), { menuId })).plan).toEqual(result.plan);
    signatures.add(JSON.stringify(result.plan.days));
    expect(result.list.late).toEqual([]);
    expect(eggQuantityProblems(result.plan, householdPortions(inputs.prefs))).toEqual([]);
    // Independently sum every occurrence, including diet-group add-ons, and check that the list covers it.
    const demand = new Map<string, number>();
    for (const day of result.plan.days) for (const meal of day.meals) {
      const recipe = result.plan.recipes.find((r) => r.id === meal.recipeId)!;
      for (const { item, portions } of [
        ...recipe.ingredients.map((item) => ({ item, portions: 2 })),
        ...(recipe.addOns ?? []).flatMap((a) => a.ingredients.map((item) => ({ item, portions: a.portions }))),
      ]) {
        const qty = item.quantityPerPortion * portions / (item.unit === "pc" ? 1 : 1000);
        demand.set(item.ingredientId, (demand.get(item.ingredientId) ?? 0) + qty);
      }
    }
    expect(new Set(result.list.lines.map((l) => l.ingredientId))).toEqual(new Set(demand.keys()));
    for (const [id, needed] of demand) {
      const lines = result.list.lines.filter((l) => l.ingredientId === id);
      // A list is written to the gram: nothing may be missing beyond that rounding, not even a line of one gram.
      expect(lines.reduce((s, l) => s + l.quantityNeeded, 0), id).toBeGreaterThanOrEqual(needed - SAME_WRITTEN_AMOUNT - 1e-9);
      // Food counted by the piece is listed in whole pieces.
      for (const line of lines) if (line.baseUnit === "pc") expect(Number.isInteger(line.quantityNeeded), id).toBe(true);
    }
  }
  expect(signatures.size).toBeGreaterThan(1);
}, 30_000); // eleven whole-week generations: give slower CI machines room, like the other whole-week tests

it("generates a varied six-day menu for two adults and two children", async () => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
  const { generatePlan } = await import("../src/planner/generate.js");
  const { menuVarietyProblems } = await import("../src/domain/planningQuality.js");
  const household = prefs({ days: 6, adults: 2, children: 2, childrenAges: [5, 9] });
  const result = await generatePlan({ prefs: household, startDate: "2026-11-10", ingredients: catalog() }, new Map(), { menuId: "family-six-days" });
  expect(result.plan.days).toHaveLength(6);
  expect(menuVarietyProblems(result.plan)).toEqual([]);
  expect(result.plan.recipes.flatMap(recipe => recipe.ingredients).some(item => item.ingredientId === "tofu")).toBe(false);
});

it("writes the list with the portion factor the menu row keeps", async () => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
  const { generatePlan } = await import("../src/planner/generate.js");
  const ingredients = catalog();
  // 2.6769 portions; the menu row keeps two decimals, and a swap reads the factor back from there.
  const family = prefs({ adults: 2, children: 1, childrenAges: [10], menuGoal: "gain_weight" });
  expect([householdPortions(family), menuPortions(family)]).toEqual([2.6769, 2.68]);
  const result = await generatePlan({ prefs: family, startDate: "2026-11-02", ingredients }, new Map(), { menuId: "factor" });
  const amounts = (lines: { ingredientId: string; trip: number; quantityNeeded: number }[]) =>
    lines.map((l) => `${l.ingredientId}:${l.trip}:${l.quantityNeeded}`).sort();
  expect(amounts(result.list.lines)).toEqual(amounts(buildIngredientList(result.plan, ingredients, 2.68, "2026-11-02").lines));
  expect(amounts(result.list.lines)).not.toEqual(amounts(buildIngredientList(result.plan, ingredients, 2.6769, "2026-11-02").lines));
});

import { afterEach, expect, it, vi } from "vitest";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";
import { eggQuantityProblems } from "../src/domain/planningQuality.js";
import { householdPortions } from "../src/domain/household.js";

// Exercise the production generation seam with the real library and catalogue. No AI or database calls.
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it("varies separate menu requests, reproduces the same menu id, and buys enough for every meal", async () => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
    PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20), PLANNER: "library",
  })) vi.stubEnv(key, value);
  const { generatePlan } = await import("../src/planner/generate.js");
  const ingredients = catalog();
  const inputs = { prefs: prefs({ budgetEur: 90 }), startDate: "2026-11-02", stores: [], ingredients,
    offers: { byIngredient: catalogOffers(), staleChains: [] } };
  const signatures = new Set<string>();
  for (const menuId of Array.from({ length: 10 }, (_, i) => `request-${i + 1}`)) {
    const result = await generatePlan(inputs, new Map(), { menuId });
    expect(result.source).toBe("library");
    if (menuId === "request-1") expect((await generatePlan(inputs, new Map(), { menuId })).plan).toEqual(result.plan);
    signatures.add(JSON.stringify(result.plan.days));
    expect(result.grocery.missing).toEqual([]);
    expect(result.grocery.late).toEqual([]);
    expect(result.grocery.total).toBeLessThanOrEqual(90);
    expect(eggQuantityProblems(result.plan, householdPortions(inputs.prefs))).toEqual([]);
    // Independently sum every occurrence, including diet-group add-ons, and check whole-pack coverage.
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
    for (const [id, needed] of demand) {
      const lines = result.grocery.lines.filter((l) => l.ingredientId === id);
      expect(lines.reduce((s, l) => s + l.packs * l.offer.packSize, 0), id).toBeGreaterThanOrEqual(needed - 1e-9);
      for (const line of lines) expect(Number.isInteger(line.packs)).toBe(true);
    }
  }
  expect(signatures.size).toBeGreaterThan(1);
}, 30_000); // eleven whole-week generations: give slower CI machines room, like the other whole-week tests

it("generates a varied six-day menu for two adults and two children with 300 EUR", async () => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
    PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20), PLANNER: "library",
  })) vi.stubEnv(key, value);
  const { generatePlan } = await import("../src/planner/generate.js");
  const { menuVarietyProblems } = await import("../src/domain/planningQuality.js");
  const household = prefs({ budgetEur: 300, days: 6, adults: 2, children: 2, childrenAges: [5, 9] });
  const result = await generatePlan({
    prefs: household, startDate: "2026-11-10", stores: [], ingredients: catalog(),
    offers: { byIngredient: catalogOffers(), staleChains: [] },
  }, new Map(), { menuId: "family-300-eur" });
  expect(result.plan.days).toHaveLength(6);
  expect(menuVarietyProblems(result.plan)).toEqual([]);
  expect(result.grocery.total).toBeLessThanOrEqual(300);
  expect(result.plan.recipes.flatMap(recipe => recipe.ingredients).some(item => item.ingredientId === "tofu")).toBe(false);
});

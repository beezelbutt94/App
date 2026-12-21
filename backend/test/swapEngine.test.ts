/**
 * Swapping one meal of a stored menu, end to end against a recorded database: the new dish comes from the recipe
 * library, the ingredient list follows it, and nothing about prices is read, written or returned.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalog, libraryInputs } from "./catalog.js";
import { prefs } from "./fixtures.js";

interface Row { id: string; ingredient_id: string; trip: number; quantity_needed: number; checked: boolean }

const state = vi.hoisted(() => ({
  menu: null as unknown,
  rows: [] as { id: string; ingredient_id: string; trip: number; quantity_needed: number; checked: boolean }[],
  earlier: [] as { old_recipe_name: string }[],
  reads: [] as string[],
  inserts: [] as { table: string; rows: unknown }[],
  deletes: [] as { table: string; ids: string[]; filters: unknown[][] }[],
  updates: [] as { table: string; values: Record<string, unknown>; filters: unknown[][] }[],
  prefs: vi.fn(),
  ingredients: vi.fn(),
  ai: vi.fn(),
}));

vi.mock("../src/supabase.js", () => {
  const query = (table: string) => {
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: unknown = null;
    let ids: string[] = [];
    const filters: unknown[][] = [];
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = (...a: unknown[]) => { filters.push(["eq", ...a]); return q; };
    q.in = (_column: string, values: string[]) => { ids = values; return q; };
    q.insert = (rows: unknown) => { op = "insert"; payload = rows; return q; };
    q.update = (values: unknown) => { op = "update"; payload = values; return q; };
    q.delete = () => { op = "delete"; return q; };
    const settle = () => {
      if (op === "insert") { state.inserts.push({ table, rows: payload }); return { data: null, error: null }; }
      if (op === "update") { state.updates.push({ table, values: payload as Record<string, unknown>, filters }); return { data: null, error: null }; }
      if (op === "delete") { state.deletes.push({ table, ids, filters }); return { data: null, error: null }; }
      state.reads.push(table);
      if (table === "menus") return { data: state.menu, error: null };
      if (table === "grocery_items") return { data: state.rows, error: null };
      if (table === "menu_swaps") return { data: state.earlier, error: null };
      return { data: null, error: null };
    };
    q.maybeSingle = async () => settle();
    q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(settle()).then(resolve);
    return q;
  };
  return {
    db: () => ({ from: (table: string) => query(table) }),
    must: <T>(r: { data: T; error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; },
  };
});
vi.mock("../src/planner/data.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/planner/data.js")>()), loadPreferences: state.prefs, loadIngredients: state.ingredients,
}));
vi.mock("../src/ai/client.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/ai/client.js")>()), structuredCall: state.ai,
}));

import { shortLifeIngredients } from "../src/board/guards.js";
import { addDays } from "../src/domain/grocery.js";
import { auditListCoverage } from "../src/domain/groceryCoverageAudit.js";
import { householdPortions } from "../src/domain/household.js";
import { planFromStored, type StoredPlan } from "../src/domain/swap.js";
import type { Preferences } from "../src/domain/types.js";
import { planFromLibrary } from "../src/library/planner.js";
import { storedRecipe } from "../src/planner/generate.js";
import { swapMeal } from "../src/planner/swap.js";

const START = "2026-12-07";
const MENU = "00000000-0000-4000-8000-0000000000aa";
const USER = "00000000-0000-4000-8000-000000000001";
const DAY = 2;
const DINNER = 2;
const NEUTRAL = { product_id: null, store_id: null, sold_by_weight: true, packs: 1, pack_size: null, unit_price_eur: 0, cost_eur: 0,
  regular_cost_eur: 0, is_promo: false, price_source: "baseline" };

interface MenuRow { id: string; status: string; start_date: string; days: number; household_portions: number; locale: string; plan: StoredPlan }
const menu = () => state.menu as MenuRow;
const dishAt = (plan: StoredPlan, day: number, index: number) => {
  const id = plan.days.find((d) => d.day === day)!.meals[index]!.recipe_id;
  return plan.recipes.find((r) => r.id === id)!;
};

/** A stored week for this household, exactly as a generation would have saved it. */
function storeWeek(household: Preferences) {
  const ingredients = shortLifeIngredients(catalog());
  const made = planFromLibrary(libraryInputs(household, START, ingredients), "swap-engine");
  if (!made.ok) throw new Error(made.problems.join("; "));
  const portions = householdPortions(household);
  const name = (id: string) => ingredients.get(id)!.nameBg;
  state.menu = { id: MENU, status: "ready", start_date: START, days: household.days, household_portions: portions, locale: "bg",
    plan: { recipes: made.plan.recipes.map((r) => storedRecipe(r, name, portions, ingredients)),
      days: made.plan.days.map((d) => ({ day: d.day, date: addDays(START, d.day),
        meals: d.meals.map((m) => ({ meal_type: m.mealType, recipe_id: m.recipeId })) })),
      notes: [...made.plan.notes] } } satisfies MenuRow;
  state.rows = made.list.lines.map((l, i) => ({ id: `row-${i}`, ingredient_id: l.ingredientId, trip: l.trip, quantity_needed: l.quantityNeeded, checked: false }));
  state.prefs.mockResolvedValue({ ...household });
  state.ingredients.mockResolvedValue(catalog());
  return { ingredients, portions };
}

const added = () => state.inserts.filter((i) => i.table === "grocery_items").flatMap((i) => i.rows as Record<string, unknown>[]);
const dropped = () => new Set(state.deletes.flatMap((d) => d.ids));
const savedPlan = () => state.updates.find((u) => u.table === "menus")!.values.plan as StoredPlan;

/** The database after the swap: the rows that stayed plus the rows that were added. */
function listAfter(): Row[] {
  const gone = dropped();
  return [...state.rows.filter((r) => !gone.has(r.id) || r.checked),
    ...added().map((r, i) => ({ id: `new-${i}`, ingredient_id: r.ingredient_id as string, trip: r.trip as number,
      quantity_needed: r.quantity_needed as number, checked: false }))];
}

const forget = () => { state.reads.length = 0; state.inserts.length = 0; state.deletes.length = 0; state.updates.length = 0; };

beforeEach(() => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
    PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20), PLANNER: "library",
  })) vi.stubEnv(key, value);
  state.earlier = [];
  forget();
  state.prefs.mockReset();
  state.ingredients.mockReset();
  state.ai.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("swapping a meal of a stored menu", () => {
  it("puts another dish in that one slot, makes the list follow it and records the swap, with nothing about prices", async () => {
    const { ingredients, portions } = storeWeek(prefs());
    const before = menu().plan;
    const old = dishAt(before, DAY, DINNER);
    const result = await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });

    expect(Object.keys(result).sort()).toEqual(["attempts", "recipe"]);
    expect(result.attempts).toBe(1);
    expect(result.recipe.meal_type).toBe("dinner");
    expect(result.recipe.name).not.toBe(old.name);
    expect(Object.keys(result.recipe).filter((k) => /cost|price|eur|saving|store|budget/i.test(k))).toEqual([]);
    expect(state.ai).not.toHaveBeenCalled();
    expect([...new Set(state.reads)].sort()).toEqual(["grocery_items", "menu_swaps", "menus"]);

    // The menu: only that slot changed; totals left from the time menus had prices are cleared.
    const update = state.updates.find((u) => u.table === "menus")!;
    expect(update.filters).toEqual([["eq", "id", MENU]]);
    expect(Object.keys(update.values).sort()).toEqual(["cost_breakdown", "plan", "price_data_stale", "regular_cost_eur", "savings_eur", "total_cost_eur"]);
    expect(update.values).toMatchObject({ total_cost_eur: null, regular_cost_eur: null, savings_eur: null, cost_breakdown: null, price_data_stale: false });
    const after = savedPlan();
    expect(dishAt(after, DAY, DINNER).id).toBe(result.recipe.id);
    for (const day of before.days) day.meals.forEach((meal, index) => {
      if (day.day === DAY && index === DINNER) return;
      expect(after.days.find((d) => d.day === day.day)!.meals[index]).toEqual(meal);
    });

    // The swap log: what was turned down and what replaced it. No price difference is recorded.
    expect(state.inserts.find((i) => i.table === "menu_swaps")!.rows).toEqual({
      menu_id: MENU, user_id: USER, day: DAY, meal_index: DINNER, reason: "dislike_taste",
      old_recipe_name: old.name, new_recipe_name: result.recipe.name,
      old_difficulty: old.difficulty, new_difficulty: result.recipe.difficulty,
    });

    // The list: new lines are plain ingredient lines; lines of untouched ingredients are left exactly as they were.
    for (const row of added()) expect(row).toMatchObject({ menu_id: MENU, user_id: USER, ...NEUTRAL });
    for (const d of state.deletes) expect(d.filters).toContainEqual(["eq", "checked", false]);
    const touched = new Set([...old.ingredients, ...result.recipe.ingredients].map((x) => x.ingredient_id));
    const gone = dropped();
    for (const row of state.rows) if (!touched.has(row.ingredient_id)) expect(gone.has(row.id), row.ingredient_id).toBe(false);
    for (const row of added()) expect(touched.has(row.ingredient_id as string), row.ingredient_id as string).toBe(true);
    expect(added().length + gone.size).toBeGreaterThan(0);
    const lines = listAfter().map((r) => ({ ingredientId: r.ingredient_id, trip: r.trip, quantityNeeded: r.quantity_needed }));
    expect(auditListCoverage(planFromStored(after), ingredients, portions, { lines, late: [] })).toEqual([]);
  });

  it("does not offer again a dish the household already turned down for this meal", async () => {
    storeWeek(prefs());
    const original = dishAt(menu().plan, DAY, DINNER).name;
    const first = await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    // The database as the first swap left it.
    state.rows = listAfter();
    menu().plan = savedPlan();
    state.earlier = [{ old_recipe_name: original }];
    forget();
    const second = await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    expect(new Set([original, first.recipe.name, second.recipe.name]).size).toBe(3);
    expect(state.inserts.find((i) => i.table === "menu_swaps")!.rows).toMatchObject({
      old_recipe_name: first.recipe.name, new_recipe_name: second.recipe.name,
    });
  });

  it("never takes a line the household has ticked off from its list", async () => {
    const { ingredients, portions } = storeWeek(prefs());
    const old = dishAt(menu().plan, DAY, DINNER);
    const bought = new Set(old.ingredients.map((x) => x.ingredient_id));
    for (const row of state.rows) if (bought.has(row.ingredient_id)) row.checked = true;
    expect(state.rows.some((r) => r.checked)).toBe(true);
    await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    const gone = dropped();
    for (const row of state.rows.filter((r) => r.checked)) expect(gone.has(row.id), row.ingredient_id).toBe(false);
    // What is ticked off is at home already: the swapped week is still covered by the list as a whole.
    const lines = listAfter().map((r) => ({ ingredientId: r.ingredient_id, trip: r.trip, quantityNeeded: r.quantity_needed }));
    expect(auditListCoverage(planFromStored(savedPlan()), ingredients, portions, { lines, late: [] })).toEqual([]);
  });

  it("reads the published app's old price reason as a plain request for another dish", async () => {
    storeWeek(prefs());
    const old = dishAt(menu().plan, DAY, DINNER).name;
    const result = await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "too_expensive" });
    expect(result.recipe.name).not.toBe(old);
    expect(state.inserts.find((i) => i.table === "menu_swaps")!.rows).toMatchObject({ reason: "too_expensive" });
    expect(state.ai).not.toHaveBeenCalled();
  });

  it("keeps the household's present restrictions: a dish swapped in for a vegetarian household has no meat or fish", async () => {
    const { ingredients } = storeWeek(prefs());
    // The week was planned for omnivores; since then the household turned vegetarian.
    state.prefs.mockResolvedValue(prefs({ diet: "vegetarian" }));
    const result = await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    for (const item of result.recipe.ingredients) {
      const ingredient = ingredients.get(item.ingredient_id)!;
      expect(ingredient.isMeat || ingredient.isFish, item.ingredient_id).toBe(false);
    }
  });
});

describe("a swap that cannot be made", () => {
  const request = { userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" as const };

  it("answers 404 for a menu that is not this user's", async () => {
    storeWeek(prefs());
    state.menu = null;
    await expect(swapMeal(request)).rejects.toMatchObject({ status: 404, code: "not_found" });
  });

  it("answers 409 while the menu is still being made", async () => {
    storeWeek(prefs());
    menu().status = "generating";
    await expect(swapMeal(request)).rejects.toMatchObject({ status: 409, code: "menu_not_ready" });
  });

  it("answers 409 when the household has no settings", async () => {
    storeWeek(prefs());
    state.prefs.mockResolvedValue(null);
    await expect(swapMeal(request)).rejects.toMatchObject({ status: 409, code: "onboarding_incomplete" });
  });

  it("answers 400 for a meal the menu does not have, and writes nothing", async () => {
    storeWeek(prefs());
    await expect(swapMeal({ ...request, day: 9 })).rejects.toMatchObject({ status: 400, code: "no_such_meal" });
    await expect(swapMeal({ ...request, mealIndex: 4 })).rejects.toMatchObject({ status: 400, code: "no_such_meal" });
    expect(state.inserts).toEqual([]);
    expect(state.updates).toEqual([]);
    expect(state.deletes).toEqual([]);
  });
});

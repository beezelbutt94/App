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
  /** Lines someone ticks off while the swap runs: read as unticked, ticked by the time the swap writes. */
  tickedMeanwhile: new Set<string>(),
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
      if (op === "update") {
        state.updates.push({ table, values: payload as Record<string, unknown>, filters });
        if (table !== "grocery_items") return { data: null, error: null };
        // As the database answers: the lines that matched every filter, here one unticked line by its id.
        const id = filters.find((f) => f[1] === "id")?.[2];
        const unticked = filters.some((f) => f[1] === "checked" && f[2] === false);
        return { data: state.rows.filter((r) => r.id === id && !(unticked && (r.checked || state.tickedMeanwhile.has(r.id)))).map((r) => ({ id: r.id })), error: null };
      }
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
import { addDays, buildIngredientList } from "../src/domain/grocery.js";
import { auditListCoverage } from "../src/domain/groceryCoverageAudit.js";
import { householdPortions, menuPortions } from "../src/domain/household.js";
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

/**
 * A stored week for this household, exactly as a generation would have saved it. `writtenWith` writes the list with
 * another portion factor than the menu row keeps, as menus made before the two were the same number have it.
 */
function storeWeek(household: Preferences, writtenWith?: number) {
  const ingredients = shortLifeIngredients(catalog());
  const made = planFromLibrary(libraryInputs(household, START, ingredients), "swap-engine");
  if (!made.ok) throw new Error(made.problems.join("; "));
  const portions = menuPortions(household);
  const name = (id: string) => ingredients.get(id)!.nameBg;
  const list = writtenWith === undefined ? made.list : buildIngredientList(made.plan, ingredients, writtenWith, START);
  state.menu = { id: MENU, status: "ready", start_date: START, days: household.days, household_portions: portions, locale: "bg",
    plan: { recipes: made.plan.recipes.map((r) => storedRecipe(r, name, portions, ingredients)),
      days: made.plan.days.map((d) => ({ day: d.day, date: addDays(START, d.day),
        meals: d.meals.map((m) => ({ meal_type: m.mealType, recipe_id: m.recipeId })) })),
      notes: [...made.plan.notes] } } satisfies MenuRow;
  state.rows = list.lines.map((l, i) => ({ id: `row-${i}`, ingredient_id: l.ingredientId, trip: l.trip, quantity_needed: l.quantityNeeded, checked: false }));
  state.prefs.mockResolvedValue({ ...household });
  state.ingredients.mockResolvedValue(catalog());
  return { ingredients, portions };
}

const added = () => state.inserts.filter((i) => i.table === "grocery_items").flatMap((i) => i.rows as Record<string, unknown>[]);
const dropped = () => new Set(state.deletes.flatMap((d) => d.ids));
/** Lines rewritten in place, by the id they keep. A line ticked off meanwhile is not rewritten. */
const rewritten = () => new Map(state.updates.filter((u) => u.table === "grocery_items")
  .map((u) => [u.filters.find((f) => f[1] === "id")![2] as string, u.values] as const)
  .filter(([id]) => !state.tickedMeanwhile.has(id)));
const savedPlan = () => state.updates.find((u) => u.table === "menus")!.values.plan as StoredPlan;
const key = (r: { ingredient_id: string; trip: number }) => `${r.ingredient_id}:${r.trip}`;

let serial = 0;
/** The database after the swap: the rows that stayed, with the amounts rewritten in place, plus the rows that were added. */
function listAfter(): Row[] {
  const gone = dropped();
  const changed = rewritten();
  return [...state.rows.filter((r) => !gone.has(r.id) || r.checked || state.tickedMeanwhile.has(r.id))
    .map((r) => ({ ...r, checked: r.checked || state.tickedMeanwhile.has(r.id),
      quantity_needed: changed.has(r.id) ? changed.get(r.id)!.quantity_needed as number : r.quantity_needed })),
    ...added().map((r) => ({ id: `new-${serial++}`, ingredient_id: r.ingredient_id as string, trip: r.trip as number,
      quantity_needed: r.quantity_needed as number, checked: false }))];
}

const forget = () => { state.reads.length = 0; state.inserts.length = 0; state.deletes.length = 0; state.updates.length = 0; };

beforeEach(() => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
    PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20), PLANNER: "library",
  })) vi.stubEnv(key, value);
  state.earlier = [];
  state.tickedMeanwhile.clear();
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

    // The list: new and rewritten lines are plain ingredient lines; lines of untouched ingredients are left exactly as
    // they were.
    for (const row of added()) expect(row).toMatchObject({ menu_id: MENU, user_id: USER, ...NEUTRAL });
    for (const d of state.deletes) expect(d.filters).toContainEqual(["eq", "checked", false]);
    const touched = new Set([...old.ingredients, ...result.recipe.ingredients].map((x) => x.ingredient_id));
    const gone = dropped();
    const changed = rewritten();
    for (const row of state.rows) if (!touched.has(row.ingredient_id)) {
      expect(gone.has(row.id), row.ingredient_id).toBe(false);
      expect(changed.has(row.id), row.ingredient_id).toBe(false);
    }
    for (const row of added()) expect(touched.has(row.ingredient_id as string), row.ingredient_id as string).toBe(true);
    expect(added().length + gone.size + changed.size).toBeGreaterThan(0);
    // A line whose amount changed is rewritten where it stands: only unticked, by its id, with every column a line has
    // and without the columns that say whose it is or whether it is ticked.
    expect(changed.size).toBeGreaterThan(0);
    for (const update of state.updates.filter((u) => u.table === "grocery_items")) {
      expect(update.filters).toEqual([["eq", "id", expect.any(String)], ["eq", "checked", false]]);
      expect(update.values).toMatchObject(NEUTRAL);
      expect(Object.keys(update.values)).not.toEqual(expect.arrayContaining(["id", "menu_id", "user_id", "checked"]));
      const row = state.rows.find((r) => r.id === update.filters[0]![2])!;
      expect(update.values).toMatchObject({ ingredient_id: row.ingredient_id, trip: row.trip });
      expect(update.values.quantity_needed).not.toBe(row.quantity_needed);
    }
    // No line is deleted and written again: a new line is for an ingredient that had no open line, and a deleted
    // line's ingredient is off the list.
    const open = new Set(state.rows.filter((r) => !r.checked).map(key));
    for (const row of added()) expect(open.has(key(row as unknown as Row)), row.ingredient_id as string).toBe(false);
    const now = listAfter();
    for (const row of state.rows.filter((r) => gone.has(r.id))) expect(now.some((r) => key(r) === key(row)), row.ingredient_id).toBe(false);
    const lines = now.map((r) => ({ ingredientId: r.ingredient_id, trip: r.trip, quantityNeeded: r.quantity_needed }));
    expect(auditListCoverage(planFromStored(after), ingredients, portions, { lines, late: [] })).toEqual([]);
  });

  it("shows the published app, which never forgets a line of its menu, no line next to its replacement", async () => {
    storeWeek(prefs());
    // App 1.4.0 keeps the lines of its menu by id: it adds and overwrites, and never removes one. So a line the week
    // still needs must keep its id through a swap; forgetting the lines a swap takes off the week is the app's part.
    const phone = new Map(state.rows.map((r) => [r.id, r]));
    for (const [day, mealIndex] of [[DAY, DINNER], [4, DINNER], [5, 1]] as const) {
      const before = state.rows;
      await swapMeal({ userId: USER, menuId: MENU, day, mealIndex, reason: "dislike_taste" });
      const gone = dropped();
      state.rows = listAfter();
      menu().plan = savedPlan();
      forget();
      for (const row of state.rows) phone.set(row.id, row);
      // What this swap took off the list is not on it under another id.
      for (const row of before.filter((r) => gone.has(r.id))) expect(state.rows.some((r) => key(r) === key(row)), row.ingredient_id).toBe(false);
      // Every line the phone holds for an ingredient the week needs shows the amount the list has now.
      for (const row of state.rows) expect(phone.get(row.id)!.quantity_needed).toBe(row.quantity_needed);
      // And no line this swap left on the list is on the phone twice, under an id from before the swap.
      const kept = new Set(before.filter((r) => !gone.has(r.id)).map(key));
      const ids = new Set(state.rows.map((r) => r.id));
      const twice = before.filter((r) => !ids.has(r.id) && kept.has(key(r)));
      expect(twice.map((r) => r.ingredient_id)).toEqual([]);
    }
  });

  it("adds a line beside one that was ticked off while the swap ran", async () => {
    storeWeek(prefs());
    await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    const [id, values] = [...rewritten()][0]!;
    const insertedBefore = added().length;
    // The same swap again, and this time that line is ticked off between the read and the write.
    forget();
    state.tickedMeanwhile.add(id);
    await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    expect(added().length).toBe(insertedBefore + 1);
    expect(added()).toContainEqual(expect.objectContaining({ ingredient_id: values.ingredient_id, trip: values.trip,
      quantity_needed: values.quantity_needed, menu_id: MENU, user_id: USER }));
    expect(dropped().has(id)).toBe(false);
  });

  it("leaves an older list as it was written wherever the swap changes nothing", async () => {
    // First, which ingredients this swap touches.
    storeWeek(prefs());
    await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    const touched = new Set([...added().map((r) => r.ingredient_id as string), ...state.rows.filter((r) => dropped().has(r.id) || rewritten().has(r.id)).map((r) => r.ingredient_id)]);
    forget();
    // The same week as an older menu holds it: one ingredient was at home and never on the list, another only in part.
    storeWeek(prefs());
    const untouched = state.rows.filter((r) => !touched.has(r.ingredient_id));
    const [atHome, inPart] = [untouched[0]!, untouched[1]!];
    state.rows = state.rows.filter((r) => r.id !== atHome.id).map((r) => (r.id === inPart.id ? { ...r, quantity_needed: r.quantity_needed / 2 } : r));
    await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    expect(added().map((r) => r.ingredient_id)).not.toContain(atHome.ingredient_id);
    expect(rewritten().has(inPart.id)).toBe(false);
    expect(dropped().has(inPart.id)).toBe(false);
    expect(touched.size).toBeGreaterThan(0);
  });

  it("adds no few-gram lines when the list was written with a finer portion factor than the menu row keeps", async () => {
    const family = prefs({ adults: 2, children: 1, childrenAges: [10], menuGoal: "gain_weight" });
    expect([householdPortions(family), menuPortions(family)]).toEqual([2.6769, 2.68]);
    // A menu made before both were the same number: the list with 2.6769 portions, the menu row with 2.68.
    const { ingredients } = storeWeek(family, householdPortions(family));
    const old = dishAt(menu().plan, DAY, DINNER);
    for (const row of state.rows) row.checked = true;
    const result = await swapMeal({ userId: USER, menuId: MENU, day: DAY, mealIndex: DINNER, reason: "dislike_taste" });
    const used = new Set([...old.ingredients, ...result.recipe.ingredients].map((x) => x.ingredient_id));
    // Everything is bought already. Only what the new dish brings is added; no "10 g" of something neither dish uses.
    for (const row of added()) expect(used.has(row.ingredient_id as string), `${row.ingredient_id} ${row.quantity_needed}`).toBe(true);
    expect(added().every((row) => ingredients.has(row.ingredient_id as string))).toBe(true);
    expect(dropped().size).toBe(0);
    expect(rewritten().size).toBe(0);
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

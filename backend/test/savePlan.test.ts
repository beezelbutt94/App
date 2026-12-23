/**
 * What is written when a finished menu is saved: the recipes, the days, the notes and the ingredient list. The tables
 * still have the columns of the former priced shopping list (and the published app reads them), so the list rows carry
 * neutral values there: no product, no shop, one "pack", zero prices.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalog, libraryInputs } from "./catalog.js";
import { ING, prefs } from "./fixtures.js";

const state = vi.hoisted(() => ({
  inserts: [] as { table: string; rows: Record<string, unknown>[] }[],
  updates: [] as { table: string; values: Record<string, unknown>; filters: unknown[][] }[],
  fail: null as null | { table: string; message: string },
}));
vi.mock("../src/supabase.js", () => {
  const query = (table: string) => {
    const filters: unknown[][] = [];
    let values: Record<string, unknown> | null = null;
    const q: Record<string, unknown> = {};
    q.insert = (rows: Record<string, unknown>[]) => { state.inserts.push({ table, rows }); return q; };
    q.update = (v: Record<string, unknown>) => { values = v; return q; };
    q.eq = (...a: unknown[]) => { filters.push(["eq", ...a]); return q; };
    q.then = (resolve: (v: unknown) => unknown) => {
      if (values) state.updates.push({ table, values, filters });
      const error = state.fail?.table === table ? { message: state.fail.message } : null;
      return Promise.resolve({ data: null, error }).then(resolve);
    };
    return q;
  };
  return {
    db: () => ({ from: (table: string) => query(table) }),
    must: <T>(r: { data: T; error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; },
  };
});

import { shortLifeIngredients } from "../src/board/guards.js";
import { planFromLibrary } from "../src/library/planner.js";
import { listRow, savePlan, type PlanInputs, type PlanResult } from "../src/planner/generate.js";

const START = "2026-12-07";
const LIST_COLUMNS = ["category", "cook_by", "cost_eur", "display_name", "ingredient_id", "is_promo", "menu_id", "pack_size", "packs",
  "price_source", "product_id", "quantity_needed", "regular_cost_eur", "risk", "shop_on", "sold_by_weight", "store_id", "trip",
  "unit", "unit_price_eur", "user_id"];

function planned(household = prefs()): { inputs: PlanInputs; result: PlanResult } {
  const ingredients = shortLifeIngredients(catalog());
  const made = planFromLibrary(libraryInputs(household, START, ingredients), "save-plan");
  if (!made.ok) throw new Error(made.problems.join("; "));
  return { inputs: { prefs: household, startDate: START, ingredients },
    result: { plan: made.plan, list: made.list, attempts: 1, guidance: [], source: "library" } };
}

/** Every key anywhere inside a stored value. */
function keysOf(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) keysOf(v, into);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { into.add(k); keysOf(v, into); }
  return into;
}

beforeEach(() => { state.inserts.length = 0; state.updates.length = 0; state.fail = null; });
afterEach(() => vi.unstubAllEnvs());

describe("a list line as a stored row", () => {
  it("is the ingredient and the amount the recipes need, with neutral values in the old price columns", () => {
    const row = listRow({ ingredientId: "rice", baseUnit: "kg", trip: 0, shopOn: START, quantityNeeded: 0.3, risk: "stable", cookBy: null },
      ING.rice!, "bg");
    expect(row).toEqual({
      ingredient_id: "rice", display_name: "Ориз · 300 г", quantity_needed: 0.3, unit: "kg", category: "grains",
      trip: 0, shop_on: START, risk: "stable", cook_by: null,
      product_id: null, store_id: null, sold_by_weight: true, packs: 1, pack_size: null,
      unit_price_eur: 0, cost_eur: 0, regular_cost_eur: 0, is_promo: false, price_source: "baseline",
    });
  });

  it("reads in the household's language and counts pieces as pieces", () => {
    const eggs = listRow({ ingredientId: "eggs", baseUnit: "pc", trip: 1, shopOn: "2026-12-14", quantityNeeded: 6, risk: "stable", cookBy: null },
      ING.eggs!, "en");
    expect(eggs).toMatchObject({ display_name: "Eggs · 6 pcs", quantity_needed: 6, unit: "pc", trip: 1, shop_on: "2026-12-14" });
    const chicken = listRow({ ingredientId: "chicken_breast", baseUnit: "kg", trip: 0, shopOn: START, quantityNeeded: 1.234, risk: "high",
      cookBy: "2026-12-08", freezeBy: null }, ING.chicken_breast!, "bg");
    // Rounded up on the label, never down; the exact amount stays in quantity_needed.
    expect(chicken).toMatchObject({ display_name: "Пилешко филе · 1,25 кг", quantity_needed: 1.234, risk: "high", cook_by: "2026-12-08" });
  });
});

describe("saving a finished menu", () => {
  it("writes one row per list line with every required column filled and nothing priced", async () => {
    const { inputs, result } = planned();
    await savePlan("menu-1", "user-1", inputs, result);
    expect(state.inserts).toHaveLength(1);
    const { table, rows } = state.inserts[0]!;
    expect(table).toBe("grocery_items");
    expect(rows).toHaveLength(result.list.lines.length);
    expect(rows.length).toBeGreaterThan(15);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(LIST_COLUMNS);
      expect(row).toMatchObject({ menu_id: "menu-1", user_id: "user-1", product_id: null, store_id: null, sold_by_weight: true,
        packs: 1, pack_size: null, unit_price_eur: 0, cost_eur: 0, regular_cost_eur: 0, is_promo: false, price_source: "baseline" });
      const ingredient = inputs.ingredients.get(row.ingredient_id as string)!;
      expect(row.display_name).toMatch(new RegExp(`^${ingredient.nameBg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} · [\\d,]+ (г|кг|мл|л|бр\\.)$`));
      expect(row.quantity_needed as number).toBeGreaterThan(0);
      expect(row.unit).toBe(ingredient.baseUnit);
      expect(row.category).toBe(ingredient.category);
      for (const column of LIST_COLUMNS.filter((c) => !["cook_by", "pack_size", "product_id", "store_id"].includes(c))) {
        expect(row[column], column).not.toBeNull();
        expect(row[column], column).not.toBeUndefined();
      }
    }
  });

  it("marks the menu ready with its recipes, days and notes, and writes no total, saving, budget or shop", async () => {
    const { inputs, result } = planned(prefs({ menuGoal: "lose_weight", menuStyle: "high_vitamin" }));
    await savePlan("menu-1", "user-1", inputs, result);
    expect(state.updates).toHaveLength(1);
    const { table, values, filters } = state.updates[0]!;
    expect(table).toBe("menus");
    expect(filters).toEqual([["eq", "id", "menu-1"]]);
    expect(Object.keys(values).sort()).toEqual(["error", "generation_attempts", "plan", "safety_check_passed", "status"]);
    expect(values).toMatchObject({ status: "ready", safety_check_passed: true, generation_attempts: 1, error: null });
    const plan = values.plan as { recipes: { ingredients: { quantity_household: number; quantity_per_portion: number }[] }[];
      days: { day: number; date: string; meals: unknown[]; cook_first: string[] }[]; notes: string[]; source: string;
      personalisation: unknown };
    expect(plan.source).toBe("library");
    expect(plan.personalisation).toEqual({ goal: "lose_weight", style: "high_vitamin" });
    expect(plan.days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(plan.days.every((d) => d.meals.length === 3 && Array.isArray(d.cook_first))).toBe(true);
    expect(plan.recipes.length).toBeGreaterThan(5);
    // Amounts are stored for one adult portion and for the whole household (two adults here).
    const first = plan.recipes[0]!.ingredients[0]!;
    expect(first.quantity_household).toBeCloseTo(first.quantity_per_portion * 2, 1);
    expect(plan.notes.length).toBeGreaterThan(0);
    const priced = [...keysOf(values)].filter((k) => /cost|price|budget|saving|store|shop|promo|eur|pack|loyalty/i.test(k));
    expect(priced).toEqual([]);
  });

  it("refuses a menu whose list does not cover its recipes, before anything is written", async () => {
    const { inputs, result } = planned();
    const short = { ...result, list: { ...result.list, lines: result.list.lines.slice(1) } };
    await expect(savePlan("menu-1", "user-1", inputs, short)).rejects.toMatchObject({ code: "ai_failed", message: "Cannot save an incomplete menu" });
    expect(state.inserts).toEqual([]);
    expect(state.updates).toEqual([]);
  });

  it("does not mark the menu ready when its list could not be stored", async () => {
    const { inputs, result } = planned();
    state.fail = { table: "grocery_items", message: "violates not-null constraint" };
    await expect(savePlan("menu-1", "user-1", inputs, result)).rejects.toThrow("save grocery items: violates not-null constraint");
    expect(state.updates).toEqual([]);
  });
});

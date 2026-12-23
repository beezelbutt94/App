import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  updates: [] as { table: string; values: Record<string, unknown>; filters: unknown[][] }[],
  inflight: 0,
  countErrors: {} as { inflight?: { message: string }; today?: { message: string } },
  inserts: [] as string[],
  inserted: [] as { table: string; values: Record<string, unknown> }[],
  tables: [] as string[],
  rpcs: [] as string[],
  background: [] as Promise<unknown>[],
  deadline: vi.fn(),
  plan: vi.fn(),
  save: vi.fn(),
  usable: vi.fn(),
  inputs: vi.fn(),
  prefs: vi.fn(),
}));

vi.mock("@vercel/functions", () => ({ waitUntil: (p: Promise<unknown>) => { state.background.push(p); } }));
vi.mock("../src/ai/client.js", () => ({
  aiUnavailable: () => false,
  withAiDeadline: (deadline: number, work: () => Promise<unknown>) => { state.deadline(deadline); return work(); },
}));
vi.mock("../src/householdAccess.js", () => ({ householdOwnerOf: async () => null }));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn(async () => undefined) }));
vi.mock("../src/planner/data.js", () => ({ loadPreferences: state.prefs }));
vi.mock("../src/planner/generate.js", () => {
  class PlanningError extends Error { constructor(public code: string, message: string, public details?: unknown) { super(message); } }
  return { PlanningError, usableIngredients: state.usable, loadInputs: state.inputs, savePlan: state.save, generatePlan: state.plan };
});
vi.mock("../src/supabase.js", () => {
  const query = (table: string) => {
    const filters: unknown[][] = [];
    let values: Record<string, unknown> | null = null;
    const q: Record<string, unknown> = {};
    for (const op of ["select", "eq", "gte", "lt", "order", "limit", "single", "maybeSingle", "delete"]) {
      q[op] = (...a: unknown[]) => { filters.push([op, ...a]); return q; };
    }
    q.update = (v: Record<string, unknown>) => { values = v; return q; };
    q.insert = (v: Record<string, unknown>) => { state.inserts.push(table); state.inserted.push({ table, values: v }); filters.push(["insert"]); return q; };
    q.then = (resolve: (v: unknown) => unknown) => {
      if (values) state.updates.push({ table, values, filters });
      const head = filters.some((f) => f[0] === "select" && (f[2] as { head?: boolean } | undefined)?.head);
      const inflight = head && filters.some((f) => f[0] === "eq" && f[1] === "status");
      if (table === "app_admins") return Promise.resolve({ data: null, error: null }).then(resolve);
      if (filters.some((f) => f[0] === "insert")) return Promise.resolve({ data: { id: "m-new" }, error: null }).then(resolve);
      if (head) {
        const error = (inflight ? state.countErrors.inflight : state.countErrors.today) ?? null;
        return Promise.resolve({ count: error ? null : inflight ? state.inflight : 0, error }).then(resolve);
      }
      if (table === "menus" && filters.some((f) => f[0] === "limit")) return Promise.resolve({ data: [{ id: "m-new" }], error: null }).then(resolve);
      if (table === "menus" && !values) return Promise.resolve({ data: { id: "m-new" }, error: null }).then(resolve);
      return Promise.resolve({ data: [], error: null }).then(resolve);
    };
    return q;
  };
  return {
    requireUser: async () => ({ id: "00000000-0000-4000-8000-000000000001" }),
    must: <T>(r: { data: T; error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; },
    db: () => ({
      rpc: async (name: string) => { state.rpcs.push(name); return { data: false, error: null }; },
      from: (table: string) => { state.tables.push(table); return query(table); },
    }),
  };
});

import { POST } from "../api/plan/generate.js";
import { PlanningError } from "../src/planner/generate.js";
import { prefs } from "./fixtures.js";

const USER = "00000000-0000-4000-8000-000000000001";

const generate = () => POST(new Request("https://api.example.test/api/plan/generate", {
  method: "POST", headers: { "content-type": "application/json" }, body: "{}",
}));

beforeEach(() => {
  state.updates.length = 0;
  state.background.length = 0;
  state.inflight = 0;
  state.countErrors = {};
  state.inserts.length = 0;
  state.inserted.length = 0;
  state.tables.length = 0;
  state.rpcs.length = 0;
  state.deadline.mockReset();
  state.plan.mockReset();
  state.save.mockReset();
  state.usable.mockReset().mockReturnValue([]);
  state.prefs.mockReset().mockResolvedValue(prefs());
  state.inputs.mockReset().mockImplementation(async (p: unknown, startDate: string) => ({ prefs: p, startDate, ingredients: new Map() }));
});

describe("menu generation that the platform stopped", () => {
  it("marks the household's menus still 'generating' after ten minutes as failed before planning again", async () => {
    state.inflight = 1;
    const before = Date.now();
    const response = await generate();
    const after = Date.now();
    expect(response.status).toBe(409);
    const stale = state.updates.find((u) => u.table === "menus" && u.values.status === "failed")!;
    expect(stale.filters).toContainEqual(["eq", "user_id", "00000000-0000-4000-8000-000000000001"]);
    expect(stale.filters).toContainEqual(["eq", "status", "generating"]);
    // The cutoff is exactly ten minutes before the moment the request started, and that moment lies between the
    // two clock readings. No allowance for a slow machine is needed, or possible to guess.
    const cutoff = Date.parse(stale.filters.find((f) => f[0] === "lt")![2] as string);
    expect(cutoff + 10 * 60_000).toBeGreaterThanOrEqual(before);
    expect(cutoff + 10 * 60_000).toBeLessThanOrEqual(after);
  });

  it("bounds the AI work a minute before the function limit and records a run that ran out of time as failed", async () => {
    state.plan.mockRejectedValue(new PlanningError("ai_failed", "Menu generation ran out of time"));
    const before = Date.now();
    const response = await generate();
    const after = Date.now();
    expect(response.status).toBe(202);
    await Promise.all(state.background);
    // Four minutes after the request started: the five-minute function limit less the minute kept for saving.
    const deadline = state.deadline.mock.calls[0]![0] as number;
    expect(deadline - 240_000).toBeGreaterThanOrEqual(before);
    expect(deadline - 240_000).toBeLessThanOrEqual(after);
    const failed = state.updates.filter((u) => u.table === "menus" && u.values.status === "failed").at(-1)!;
    expect(JSON.parse(failed.values.error as string)).toMatchObject({ code: "ai_failed" });
    expect(failed.filters).toContainEqual(["eq", "id", "m-new"]);
  });
});

describe("menu generation is free for every account", () => {
  it("plans without reading a subscription or a free-plan counter, and without counting a free plan afterwards", async () => {
    state.plan.mockResolvedValue(undefined);
    const response = await generate();
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ menu_id: "m-new", status: "generating", days: 7, free_plan: false });
    await Promise.all(state.background);
    expect(state.rpcs).toEqual([]);
    expect(state.tables).not.toContain("profiles");
    expect(state.tables).not.toContain("subscriptions");
  });
});

describe("a menu is made from the household's settings alone", () => {
  it("creates the menu without a budget, shops or prices and plans it from the settings and the start date", async () => {
    const result = { plan: { recipes: [], days: [], notes: [] }, list: { lines: [], late: [] }, attempts: 1, guidance: [] };
    state.plan.mockResolvedValue(result);
    const response = await POST(new Request("https://api.example.test/api/plan/generate", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ start_date: "2026-12-21" }),
    }));
    expect(response.status).toBe(202);
    // budget_eur is a required column of the old schema: it is written as 0, and nothing else about money or shops.
    expect(state.inserted).toEqual([{ table: "menus", values: {
      user_id: USER, status: "generating", start_date: "2026-12-21", days: 7, budget_eur: 0, household_portions: 2, locale: "bg",
    } }]);
    await Promise.all(state.background);
    expect(state.inputs).toHaveBeenCalledWith(prefs(), "2026-12-21", USER);
    const inputs = await state.inputs.mock.results[0]!.value;
    expect(state.plan).toHaveBeenCalledWith(inputs, expect.any(Map), { userId: USER, menuId: "m-new" });
    expect(state.save).toHaveBeenCalledWith("m-new", USER, inputs, result);
    for (const table of ["stores", "products", "prices", "baseline_prices", "promotions", "pantry_items", "loyalty_cards"]) {
      expect(state.tables).not.toContain(table);
    }
  });

  it("answers at once when the restrictions leave too little to cook from, before a menu is counted", async () => {
    state.usable.mockImplementation(() => { throw new PlanningError("no_recipes", "Too few ingredients are left for these restrictions", { allowed: 3 }); });
    const response = await generate();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: { code: "no_recipes", message: "Too few ingredients are left for these restrictions", details: { allowed: 3 } } });
    expect(state.inserts).toEqual([]);
    expect(state.background).toEqual([]);
    expect(state.plan).not.toHaveBeenCalled();
  });

  it("records why the library had no menu, so the apps can say it", async () => {
    state.plan.mockRejectedValue(new PlanningError("no_recipes", "The recipe library has no menu for these settings", { problems: ["No library recipe fits breakfast on day 3"] }));
    expect((await generate()).status).toBe(202);
    await Promise.all(state.background);
    const failed = state.updates.filter((u) => u.table === "menus" && u.values.status === "failed").at(-1)!;
    expect(JSON.parse(failed.values.error as string)).toEqual({
      code: "no_recipes", message: "The recipe library has no menu for these settings",
      details: { problems: ["No library recipe fits breakfast on day 3"] },
    });
    expect(state.save).not.toHaveBeenCalled();
  });

  it("refuses a start date that is not a day of the calendar, before anything is written", async () => {
    for (const day of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-04-31"]) {
      state.tables.length = 0;
      const response = await POST(new Request("https://api.example.test/api/plan/generate", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ start_date: day }),
      }));
      expect(response.status, day).toBe(400);
      expect(state.inserts, day).toEqual([]);
      expect(state.background, day).toEqual([]);
    }
    // The last day of a leap February is a day.
    const leap = await POST(new Request("https://api.example.test/api/plan/generate", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ start_date: "2028-02-29" }),
    }));
    expect(leap.status).toBe(202);
  });

  it("asks the household to finish its settings first when it has none", async () => {
    state.prefs.mockResolvedValue(null);
    const response = await generate();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "onboarding_incomplete" } });
    expect(state.tables).toEqual([]);
  });
});

describe("households with allergies are held back before anything is written", () => {
  it.each([
    ["a declared milk allergy", prefs({ allergies: ["milk"] })],
    ["a gluten-free diet", prefs({ diet: "gluten_free" })],
    ["one gluten-free member in a mixed household", prefs({ adults: 3, dietGroups: [{ diet: "gluten_free", adults: 1, children: 0 }] })],
    ["a gluten-free group of children under three", prefs({ adults: 2, children: 1, childrenAges: [1],
      dietGroups: [{ diet: "gluten_free", adults: 0, children: 1, childrenAges: [1] }] })],
  ])("refuses %s with the code the apps know, using no menu and no quota", async (_name, household) => {
    state.prefs.mockResolvedValue(household);
    const response = await generate();
    expect(response.status).toBe(409);
    const body = await response.json() as { error: { code: string; message: string } };
    expect(body.error.code).toBe("unverified_product_labels");
    expect(body.error.message).toContain("етикетите");
    expect(state.tables).toEqual([]);
    expect(state.inserts).toEqual([]);
    expect(state.background).toEqual([]);
    expect(state.inputs).not.toHaveBeenCalled();
    expect(state.plan).not.toHaveBeenCalled();
  });

  it("says it in English to a household that reads English", async () => {
    state.prefs.mockResolvedValue(prefs({ allergies: ["nuts"], locale: "en" }));
    const body = await (await generate()).json() as { error: { code: string; message: string } };
    expect(body.error).toMatchObject({ code: "unverified_product_labels" });
    expect(body.error.message).toContain("product labels");
  });
});

describe("generation limits that could not be read", () => {
  it("starts a plan when both counts are read and under the limits", async () => {
    state.plan.mockResolvedValue(undefined);
    expect((await generate()).status).toBe(202);
    expect(state.inserts).toContain("menus");
    await Promise.allSettled(state.background);
  });

  it.each(["inflight", "today"] as const)("refuses to plan when the %s count fails, instead of reading it as zero", async (which) => {
    state.countErrors = { [which]: { message: "statement timeout" } };
    const response = await generate();
    expect(response.status).toBe(500);
    expect(state.inserts).not.toContain("menus");
    expect(state.plan).not.toHaveBeenCalled();
    expect(state.background).toEqual([]);
  });
});

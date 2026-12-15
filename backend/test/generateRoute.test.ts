import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  updates: [] as { table: string; values: Record<string, unknown>; filters: unknown[][] }[],
  inflight: 0,
  countErrors: {} as { inflight?: { message: string }; today?: { message: string } },
  inserts: [] as string[],
  tables: [] as string[],
  rpcs: [] as string[],
  background: [] as Promise<unknown>[],
  deadline: vi.fn(),
  plan: vi.fn(),
}));

vi.mock("@vercel/functions", () => ({ waitUntil: (p: Promise<unknown>) => { state.background.push(p); } }));
vi.mock("../src/ai/client.js", () => ({
  aiUnavailable: () => false,
  withAiDeadline: (deadline: number, work: () => Promise<unknown>) => { state.deadline(deadline); return work(); },
}));
vi.mock("../src/householdAccess.js", () => ({ householdOwnerOf: async () => null }));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn(async () => undefined) }));
vi.mock("../src/board/controller.js", () => ({ runBoardPlan: state.plan }));
vi.mock("../src/planner/data.js", () => ({
  loadPreferences: async () => ({ days: 7, budgetEur: 80, storeIds: ["s1"], adults: 2, children: 0, childrenAges: [], locale: "bg" }),
}));
vi.mock("../src/planner/generate.js", () => {
  class PlanningError extends Error { constructor(public code: string, message: string, public details?: unknown) { super(message); } }
  return { PlanningError, checkFeasibility: () => ({}), loadInputs: async () => ({ prefs: { locale: "bg" } }), savePlan: vi.fn(), generatePlan: vi.fn() };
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
    q.insert = () => { state.inserts.push(table); return q; };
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

const generate = () => POST(new Request("https://api.example.test/api/plan/generate", {
  method: "POST", headers: { "content-type": "application/json" }, body: "{}",
}));

beforeEach(() => {
  state.updates.length = 0;
  state.background.length = 0;
  state.inflight = 0;
  state.countErrors = {};
  state.inserts.length = 0;
  state.tables.length = 0;
  state.rpcs.length = 0;
  state.deadline.mockReset();
  state.plan.mockReset();
});

describe("menu generation that the platform stopped", () => {
  it("marks the household's menus still 'generating' after ten minutes as failed before planning again", async () => {
    state.inflight = 1;
    const before = Date.now();
    const response = await generate();
    expect(response.status).toBe(409);
    const stale = state.updates.find((u) => u.table === "menus" && u.values.status === "failed")!;
    expect(stale.filters).toContainEqual(["eq", "user_id", "00000000-0000-4000-8000-000000000001"]);
    expect(stale.filters).toContainEqual(["eq", "status", "generating"]);
    const cutoff = Date.parse(stale.filters.find((f) => f[0] === "lt")![2] as string);
    expect(before - cutoff).toBeGreaterThanOrEqual(10 * 60_000 - 50);
    expect(before - cutoff).toBeLessThanOrEqual(10 * 60_000 + 1_000);
  });

  it("bounds the AI work a minute before the function limit and records a run that ran out of time as failed", async () => {
    state.plan.mockRejectedValue(new PlanningError("ai_failed", "Menu generation ran out of time"));
    const before = Date.now();
    const response = await generate();
    expect(response.status).toBe(202);
    await Promise.all(state.background);
    const deadline = state.deadline.mock.calls[0]![0] as number;
    expect(deadline - before).toBeGreaterThanOrEqual(239_000);
    expect(deadline - before).toBeLessThanOrEqual(241_000);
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

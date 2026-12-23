import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  claim: { data: "claimed" as unknown, error: null as null | { code?: string; message: string } },
  counts: { perMenu: 0, today: 0, error: null as null | { message: string } },
  rpcs: [] as [string, Record<string, unknown>][],
  swap: vi.fn(),
  prefs: vi.fn(),
}));

vi.mock("../src/planner/swap.js", () => ({ swapMeal: state.swap }));
vi.mock("../src/planner/data.js", async (importActual) => ({
  ...(await importActual<typeof import("../src/planner/data.js")>()), loadPreferences: state.prefs,
}));
vi.mock("../src/supabase.js", () => {
  const countQuery = () => {
    const filters: unknown[][] = [];
    const q: Record<string, unknown> = {
      eq: (...a: unknown[]) => { filters.push(["eq", ...a]); return q; },
      gte: (...a: unknown[]) => { filters.push(["gte", ...a]); return q; },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve({
        count: filters.some((f) => f[1] === "menu_id") ? state.counts.perMenu : state.counts.today, error: state.counts.error,
      }).then(resolve),
    };
    return q;
  };
  return {
    requireUser: async () => ({ id: "00000000-0000-4000-8000-000000000001" }),
    must: <T>(r: { data: T; error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; },
    db: () => ({
      rpc: async (name: string, params: Record<string, unknown>) => {
        state.rpcs.push([name, params]);
        if (name === "claim_menu_swap") return state.claim;
        return { data: null, error: null };
      },
      from: () => ({ select: () => countQuery() }),
    }),
  };
});

import { PlanningError } from "../src/planner/generate.js";
import { POST } from "../api/menus/swap.js";
import { prefs } from "./fixtures.js";

const MENU = "00000000-0000-4000-8000-0000000000aa";
const swap = () => POST(new Request("https://api.example.test/api/menus/swap", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ menu_id: MENU, day: 1, meal_index: 0, reason: "dislike_taste" }),
}));
const calls = (name: string) => state.rpcs.filter(([n]) => n === name).map(([, p]) => p);

beforeEach(() => {
  state.claim = { data: "claimed", error: null };
  state.counts = { perMenu: 1, today: 1, error: null };
  state.rpcs.length = 0;
  state.swap.mockReset().mockResolvedValue({ recipe: { name: "Леща" }, attempts: 1 });
  state.prefs.mockReset().mockResolvedValue(prefs());
});

describe("menu swaps run one at a time per menu", () => {
  it("refuses a household with allergies before it takes a lease or counts a swap", async () => {
    state.prefs.mockResolvedValue(prefs({ allergies: ["nuts"] }));
    const response = await swap();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "unverified_product_labels" } });
    expect(state.rpcs).toEqual([]);
    expect(state.swap).not.toHaveBeenCalled();
  });

  it("claims a lease with the limits every account has, swaps, and releases the same lease", async () => {
    const response = await swap();
    expect(response.status).toBe(200);
    // The whole answer: the menu, the new dish and the swaps left. Nothing about prices.
    expect(await response.json()).toEqual({ menu_id: MENU, swaps_left: 19, recipe: { name: "Леща" } });
    const [claim] = calls("claim_menu_swap");
    expect(claim).toMatchObject({ p_menu: MENU, p_menu_limit: 20, p_day_limit: 30 });
    expect(calls("release_menu_swap")).toEqual([{ p_menu: MENU, p_lease: claim!.p_lease }]);
  });

  it("never asks whether the account has a subscription: swaps are free for everyone", async () => {
    expect((await swap()).status).toBe(200);
    expect(calls("has_active_subscription")).toEqual([]);
  });

  it("refuses a second swap of the same menu while one is running, without planning", async () => {
    state.claim = { data: "busy", error: null };
    const response = await swap();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "swap_in_progress" } });
    expect(state.swap).not.toHaveBeenCalled();
    expect(calls("release_menu_swap")).toEqual([]);
  });

  it("maps the limits decided under the lock to rate-limit answers, never to a paywall", async () => {
    state.claim = { data: "menu_limit", error: null };
    const limited = await swap();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ error: { code: "swap_limit" } });
    expect(calls("claim_menu_swap").at(-1)).toMatchObject({ p_menu_limit: 20 });
    state.claim = { data: "day_limit", error: null };
    expect((await swap()).status).toBe(429);
    state.claim = { data: "not_found", error: null };
    expect((await swap()).status).toBe(404);
    expect(state.swap).not.toHaveBeenCalled();
  });

  it("releases the lease when the planner cannot find a replacement", async () => {
    state.swap.mockRejectedValue(new PlanningError("no_recipes", "nothing fits"));
    const response = await swap();
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "swap_failed", message: "nothing fits" } });
    expect(calls("release_menu_swap")).toHaveLength(1);
  });

  it("fails closed when the claim itself errors", async () => {
    state.claim = { data: null, error: { code: "XX000", message: "db down" } };
    expect((await swap()).status).toBe(500);
    expect(state.swap).not.toHaveBeenCalled();
  });

  it("falls back to the counted limits until the lease migration is applied, and treats count errors as failures", async () => {
    state.claim = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    expect((await swap()).status).toBe(200);
    expect(calls("release_menu_swap")).toEqual([]);
    state.counts.perMenu = 19;
    expect((await swap()).status).toBe(200);
    state.counts.perMenu = 20;
    const limited = await swap();
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ error: { code: "swap_limit" } });
    state.counts = { perMenu: 0, today: 30, error: null };
    expect((await swap()).status).toBe(429);
    state.counts = { perMenu: 0, today: 0, error: { message: "timeout" } };
    expect((await swap()).status).toBe(500);
  });
});

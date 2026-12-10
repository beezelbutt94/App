import { beforeEach, afterEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rpc: vi.fn(), prefs: vi.fn(), swap: vi.fn(), from: vi.fn() }));
vi.mock("../src/supabase.js", () => ({
  db: () => ({ rpc: m.rpc, from: m.from }),
  requireUser: async () => ({ id: "owner" }),
  must: (v: { data: unknown }) => v.data,
}));
vi.mock("../src/planner/data.js", () => ({ loadPreferences: m.prefs }));
vi.mock("../src/planner/swap.js", () => ({ swapMeal: m.swap }));
import { POST, PUT } from "../api/menus/swap.js";
import { swapReceipt } from "../src/planner/atomicSwap.js";

const ids = { menu_id: "44444444-4444-4444-8444-444444444444", request_id: "55555555-5555-4555-8555-555555555555" };
const intent = { ...ids, day: 2, meal_index: 1, expected_recipe_id: "dish-7", reason: "dislike_taste", source: "generated" };
function request(body: object = intent, method = "PUT") {
  return new Request("https://example.test/api/menus/swap", { method, body: JSON.stringify(body) });
}

beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("ATOMIC_SWAP_ENABLED", "1"); });
afterEach(() => vi.unstubAllEnvs());

it("acknowledges a saved request without quota checks, replanning or returning a historical dish", async () => {
  m.rpc.mockResolvedValue({ data: true });
  const result = await PUT(request());
  expect(await result.json()).toEqual({ ...ids, replayed: true });
  expect(m.rpc).toHaveBeenCalledWith("meal_swap_applied_v2", {
    p_user: "owner", p_menu: ids.menu_id, p_request: ids.request_id, p_fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(m.prefs).not.toHaveBeenCalled();
  expect(m.from).not.toHaveBeenCalled();
  expect(m.swap).not.toHaveBeenCalled();
});

it("recovers a lost commit response only with a durable receipt", async () => {
  const checks = { count: 0, select: () => checks, eq: () => checks, gte: () => checks };
  m.from.mockReturnValue(checks);
  m.rpc.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ data: true });
  m.swap.mockRejectedValue(new Error("lost reply"));
  const result = await POST(request(intent, "POST"));
  expect(await result.json()).toEqual({ ...ids, replayed: true });
  expect(m.swap).toHaveBeenCalledOnce();
  expect(m.swap).toHaveBeenCalledWith(expect.objectContaining({ receipt: swapReceipt(intent, false), expectedRecipeId: "dish-7" }));
});

it("binds the request to the source, expected dish, reason, day and slot", () => {
  const digest = swapReceipt(intent, false)!.p_fingerprint;
  for (const change of [{day:1}, {meal_index:0}, {reason:"too_difficult"}, {expected_recipe_id:"dish-9"}, {source:"book", draft_id:ids.menu_id}]) {
    expect(swapReceipt({ ...intent, ...change }, true)!.p_fingerprint).not.toBe(digest);
  }
  expect(swapReceipt(intent, true)!.p_fingerprint).toBe(digest);
});

it("rejects incomplete commands, unverified receipts and retries on a legacy writer", async () => {
  expect((await POST(request({ ...intent, request_id: undefined }, "POST"))).status).toBe(400);
  m.rpc.mockResolvedValueOnce({data:null}).mockResolvedValueOnce({error:{code:"PT409"}});
  expect((await PUT(request())).status).toBe(503);
  expect((await PUT(request())).status).toBe(409);
  vi.stubEnv("ATOMIC_SWAP_ENABLED", "0");
  expect((await PUT(request())).status).toBe(409);
  expect(m.swap).not.toHaveBeenCalled();
  expect(m.rpc).toHaveBeenCalledTimes(2);
});

import { afterEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../src/supabase.js", () => ({ db: () => ({ rpc }) }));
import { monthlyAllowance, reserveMonthlyMenu } from "../src/planner/menuAllowance.js";

const user = "0abe8d15-106b-4e44-bb11-aa74cb8ffeba";
const retryKey = "738183ff-8901-4db6-b9c2-824e09309c0b";
const request = (shared = "no", key = retryKey) => new Request("https://example.test", {
  method: "POST", headers: { "x-menu-request": key, "x-menu-shared": shared, "x-tester": "yes" },
});
afterEach(() => { rpc.mockReset(); vi.unstubAllEnvs(); });

describe("monthly allowance", () => {
  it("preserves the legacy path unless explicitly enabled", () => {
    vi.stubEnv("KOSHIYAM_MONTHLY_GENERATIONS", "true");
    vi.stubEnv("KOSHIYAM_TESTER_USER_ID", user);
    expect(monthlyAllowance(user)).toBeNull();
    vi.stubEnv("KOSHIYAM_MONTHLY_GENERATIONS", "1");
    expect(monthlyAllowance(user)).toEqual({ tester: true, maxFreeDays: 7 });
    expect(monthlyAllowance(retryKey)).toEqual({ tester: false, maxFreeDays: 3 });
  });
  it("preserves a nonce and never accepts tester privileges from request headers", async () => {
    rpc.mockResolvedValue({ data: { id: user, created: false } });
    expect(await reserveMonthlyMenu(request("yes"), user, false, {})).toEqual({ id: user, created: false });
    expect(rpc).toHaveBeenCalledWith("reserve_monthly_menu", {
      p_user: user, p_request: retryKey, p_tester: false, p_shared: true, p_menu: {},
    });
  });
  it("rejects malformed retry keys before the RPC", async () => {
    await expect(reserveMonthlyMenu(request("yes", "bad"), user, false, {})).rejects.toMatchObject({ status: 400 });
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([
    { error: { code: "PGRST202" } }, { data: { id: user } }, { data: { error: "unexpected" } },
  ])("fails closed on missing or incompatible SQL", async reply => {
    rpc.mockResolvedValue(reply);
    await expect(reserveMonthlyMenu(request(), user, false, {})).rejects.toMatchObject({ status: 503 });
  });
  it.each(["share_reward_available", "allowance_exhausted"])("passes through %s", async code => {
    rpc.mockResolvedValue({ data: { error: code } });
    await expect(reserveMonthlyMenu(request(), user, false, {})).rejects.toMatchObject({ status: 402, code });
  });
});

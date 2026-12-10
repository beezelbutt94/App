import { afterEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../src/supabase.js", () => ({ db: () => ({ rpc }) }));
import { beginSwap, commitSwap } from "../src/planner/atomicSwap.js";

afterEach(() => { rpc.mockReset(); vi.unstubAllEnvs(); });
const args = { p_user: "user", p_menu: "menu", p_request: "nonce", p_fingerprint: "a".repeat(64), p_token: "0".repeat(64), p_add: [], p_drop: [], p_menu_update: {}, p_audit: {} };

describe("optional swap transaction", () => {
  it("leaves pre-migration installations alone", async () => {
    vi.stubEnv("ATOMIC_SWAP_ENABLED", undefined);
    expect(await beginSwap("user", "menu")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("never treats a bad setting, absent RPC or malformed token as legacy mode", async () => {
    vi.stubEnv("ATOMIC_SWAP_ENABLED", "true");
    await expect(beginSwap("user", "menu")).rejects.toMatchObject({ status: 503 });
    vi.stubEnv("ATOMIC_SWAP_ENABLED", "1");
    for (const result of [{ error: { code: "PGRST202" } }, { data: "" }]) {
      rpc.mockResolvedValueOnce(result);
      await expect(beginSwap("user", "menu")).rejects.toMatchObject({ status: 503 });
    }
  });
  it("returns the allowance measured under the database lock", async () => {
    vi.stubEnv("ATOMIC_SWAP_ENABLED", "1");
    rpc.mockResolvedValueOnce({ data: args.p_token }).mockResolvedValueOnce({ data: 0 });
    expect(await beginSwap("user", "menu")).toBe(args.p_token);
    expect(await commitSwap(args)).toBe(0);
    expect(rpc).toHaveBeenLastCalledWith("commit_meal_swap_v2", args);
  });
  it.each([["PT409",409], ["PT402",402], ["PT429",429], ["PGRST202",503], ["",503]] as const)(
    "fails closed without retry on %s", async (code, status) => {
      rpc.mockResolvedValue({ data: null, error: { code } });
      await expect(commitSwap(args)).rejects.toMatchObject({ status });
      expect(rpc).toHaveBeenCalledTimes(1);
    },
  );
});

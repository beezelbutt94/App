import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../src/http.js";

const auth = vi.hoisted(() => ({ requireUser: vi.fn(), db: vi.fn() }));
vi.mock("../src/supabase.js", () => ({ requireUser: auth.requireUser, db: auth.db, must: vi.fn() }));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  auth.requireUser.mockRejectedValue(new HttpError(401, "unauthorized", "Sign in first"));
});

describe("protected app functions require identity before any privileged work", () => {
  it.each([
    ["account deletion", () => import("../api/account/delete.js")],
    ["subscription cancellation", () => import("../api/billing/cancel.js")],
    ["billing portal", () => import("../api/billing/portal.js")],
    ["checkout", () => import("../api/billing/checkout.js")],
    ["menu generation", () => import("../api/plan/generate.js")],
    ["recipe swap", () => import("../api/menus/swap.js")],
    ["online product search", () => import("../api/products/search-online.js")],
  ] as const)("%s denies anonymous requests", async (_, load) => {
    const route = await load();
    const result = await route.POST(new Request("https://api.example.com/test", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    }));
    expect(result.status).toBe(401);
    expect(await result.json()).toMatchObject({ error: { code: "unauthorized" } });
    expect(auth.requireUser).toHaveBeenCalledTimes(1);
    expect(auth.db).not.toHaveBeenCalled();
  });
});

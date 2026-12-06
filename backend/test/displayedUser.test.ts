import { expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({db:vi.fn(),wait:vi.fn()}));
vi.mock("../src/supabase.js", () => ({ db:m.db, requireUser:async () => ({ id:"token-owner" }) }));
vi.mock("@vercel/functions", () => ({ waitUntil:m.wait }));
import { POST as generate } from "../api/plan/generate.js";
import { POST as swap, PUT as retry } from "../api/menus/swap.js";

it("rejects a bearer for a different account before quota, receipts or planning", async () => {
  for (const [fn, method] of [[generate,"POST"],[swap,"POST"],[retry,"PUT"]] as const) {
    const req = new Request("https://example.test", {
      method, headers:{"x-koshiyam-user":"displayed-owner"}, body:"{}",
    });
    const r = await fn(req);
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({error:{code:"account_changed"}});
  }
  expect(m.db).not.toHaveBeenCalled();
  expect(m.wait).not.toHaveBeenCalled();
});

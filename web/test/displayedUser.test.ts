import { beforeEach, afterEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ session:vi.fn(), from:vi.fn(), fetch:vi.fn() }));
vi.mock("@/lib/supabase", () => ({ sessionClient: async () => ({
  auth: { getUser:async () => ({data:{user:{id:"account-b"}}}), getSession:m.session },
  from:m.from,
}) }));
vi.mock("@/lib/config", () => ({ API_BASE_URL:"https://qa.invalid" }));
vi.mock("next/navigation", () => ({redirect: (url:string) => { throw new Error(url); }}));
vi.mock("next/cache", () => ({ revalidatePath:vi.fn() }));

import { POST as generate } from "../app/(bg)/app/api/generate/route";
import { POST as preferences } from "../app/(bg)/app/api/preferences/route";
import { POST as swap, PUT as retry } from "../app/(bg)/app/api/swap/route";
import { changeHouseholdStock } from "../app/(bg)/app/preferences/actions";

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("fetch", m.fetch); });
afterEach(() => vi.unstubAllGlobals());

it.each(["account-a", "", undefined])("blocks stale, blank and absent account guards (%s) before consent or usage", async expected => {
  const origin = "https://example.test";
  const headers = new Headers({origin, "x-menu-shared":"yes"});
  if (expected !== undefined) headers.set("x-koshiyam-user", expected);
  // A forged body cannot select or override either authenticated or displayed identity.
  for (const [fn,method] of [[generate,"POST"],[preferences,"POST"],[swap,"POST"],[retry,"PUT"]] as const) {
    const r = await fn(new Request(origin, {method,headers,body: JSON.stringify({user_id:"account-b"})}));
    expect(r.status).toBe(409);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toMatchObject({code:"account_changed"});
  }
  expect(m.session).not.toHaveBeenCalled();
  expect(m.from).not.toHaveBeenCalled();
  expect(m.fetch).not.toHaveBeenCalled();
});

it.each(["store","pantry"])("rejects %s changes from an old account or cached unguarded form", async kind => {
  const form = new FormData();
  form.set("kind",kind);
  form.set("operation","remove");
  form.set("id",kind==="store" ? "11111111-1111-4111-8111-111111111111" : "mushrooms");
  await expect(changeHouseholdStock(form)).rejects.toThrow("account_changed");
  form.set("expectedUser","account-a");
  await expect(changeHouseholdStock(form)).rejects.toThrow("account_changed");
  expect(m.from).not.toHaveBeenCalled();
});

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { enabled, qaFetch, run } from "../scripts/qa-auth-probe.mjs";

const host = "https://bzetosmkckoqnbcrgmwd.supabase.co";
const env = {
  ATOMIC_SWAP_ENABLED:"0", VERCEL:"1", VERCEL_ENV:"preview", VERCEL_TARGET_ENV:"preview",
  KOSHIYAM_QA_AUTH_CHECK_SHA:"a".repeat(40), VERCEL_GIT_COMMIT_SHA:"a".repeat(40),
  VERCEL_GIT_COMMIT_REF:"fix/backend-npm-script-approval", PLANNER:"library", SUPABASE_URL:host,
  SUPABASE_PUBLISHABLE_KEY:"sb_publishable_" + randomUUID(), SUPABASE_SECRET_KEY:"sb_secret_" + randomUUID(),
};
let network;
beforeEach(() => {
  network = vi.fn(() => { throw new Error("Unexpected request"); });
  vi.stubGlobal("fetch", network);
  for (const [k,v] of Object.entries(env)) vi.stubEnv(k,v);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("needs an exact opt-in and refuses other branches, modes, URLs and roles", async () => {
  expect(enabled(env)).toBe(true);
  expect(enabled({...env, KOSHIYAM_QA_AUTH_CHECK_SHA:undefined})).toBe(false);
  expect(enabled({...env, VERCEL_GIT_COMMIT_SHA:"a".repeat(7)})).toBe(false);
  for (const patch of [{PLANNER:"ai"}, {VERCEL_ENV:"production"}, {VERCEL_TARGET_ENV:"production"},
    {VERCEL_GIT_COMMIT_REF:"main"}, {SUPABASE_URL:host + ".example.org"}, {VERCEL:"0"},
    {KOSHIYAM_QA_AUTH_CHECK_SHA:"a",VERCEL_GIT_COMMIT_SHA:"a"}]) {
    expect(() => enabled({...env,...patch})).toThrow();
  }
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY",env.SUPABASE_SECRET_KEY);
  expect(await run()).toBe("FAIL keys");
  expect(network).not.toHaveBeenCalled();
});
it("cannot enumerate users, query other profiles, send mail, or contact another project", () => {
  const f = qaFetch([{id:randomUUID()}]);
  for (const p of ["/auth/v1/admin/users", "/rest/v1/profiles","/rest/v1/profiles?id=eq." + randomUUID()]) {
    expect(() => f(host+p)).toThrow();
  }
  expect(() => f(host+"/auth/v1/invite", {method:"POST"})).toThrow();
  expect(() => f("https://example.org/auth/v1/user")).toThrow();
  expect(network).not.toHaveBeenCalled();
});

// Run the real SDK with a closed in-memory transport. No test network access.
function simulate(fault) {
  const users = new Map(), grants = new Map(), bearer = new Map(), rows = new Map();
  const fixtures = new Map();
  const ok = data => Response.json(data);
  const err = (status,code) => Response.json({error_code:code, msg:"synthetic response"}, {status});
  network.mockImplementation(async (req,init) => {
    expect(init.redirect).toBe("error");
    const url = new URL(req.url), path = url.pathname, args = url.searchParams;
    const token = req.headers.get("authorization")?.split(" ")[1];
    const user = bearer.get(token);
    const admin = req.headers.get("apikey") === env.SUPABASE_SECRET_KEY;
    if (admin && path === "/auth/v1/admin/users") {
      const a = await req.json();
      expect(a.email).toMatch(/@koshiyam\.invalid$/);
      expect(a.email_confirm).toBe(true);
      if (fault === "assigned") a.id = randomUUID();
      users.set(a.id, a); rows.set(a.id, {id:a.id});
      if (fault === "lost") throw new Error("lost creation reply");
      return ok(a);
    }
    if (admin && path.startsWith("/auth/v1/admin/users/")) {
      const id = path.split("/").pop();
      if (!users.has(id)) return err(404,"user_not_found");
      const a = users.get(id);
      if (req.method === "DELETE") { users.delete(id); rows.delete(id); return ok({}); }
      return ok(fault === "changed" ? {...a, email:"other@koshiyam.invalid"} : a);
    }
    if (path === "/auth/v1/token") {
      const body = await req.json();
      const a = body.email
        ? [...users.values()].find(u=>u.email===body.email && u.password===body.password)
        : grants.get(body.refresh_token);
      if (!a) return err(400,"refresh_token_not_found");
      const access_token = randomUUID(), refresh_token = randomUUID();
      bearer.set(access_token,a);
      grants.set(refresh_token,a);
      return ok({user:a,access_token,refresh_token,expires_in:3600,token_type:"bearer"});
    }
    if (path === "/auth/v1/user") return ok(user);
    if (path === "/auth/v1/logout") {
      for (const [key,a] of grants) if (a===user) grants.delete(key);
      return ok({});
    }
    if (path === "/rest/v1/profiles") {
      const id = args.get("id").slice(3);
      if (!rows.has(id) || (!admin && user?.id !== id && fault !== "leak")) return ok([]);
      if (req.method === "PATCH") Object.assign(rows.get(id),await req.json());
      return ok([rows.get(id)]);
    }
    if (path.endsWith("/meal_swap_receipts_v2") || path.endsWith("/menu_reservations")) {
      expect(args.get("limit")).toBe("0");
      expect(req.method).toBe("GET");
      return fault === "grant" ? ok([]) : Response.json({code:"42501"}, {status:user?403:401});
    }
    if (path.startsWith("/rest/v1/")) {
      const field = path.endsWith("loyalty_cards") ? "owner_id" : "user_id";
      if (admin && req.method === "POST") {
        const data = await req.json();
        expect(users.has(data[field])).toBe(true);
        fixtures.set(path, data);
        return ok(null);
      }
      const id = args.get(field).slice(3);
      const data = fixtures.get(path);
      if (!users.has(id) || !data || data[field] !== id) return ok([]);
      if (!admin && user?.id !== id && !(fault === "write" && req.method === "PATCH")) return ok([]);
      if (req.method === "PATCH") Object.assign(data,await req.json());
      return ok([data]);
    }
    throw new Error("Unrecognized request");
  });
  return users;
}

it.each([
  ["none","PASS sign-in refresh own-profile cross-profile preferences menus grocery_items loyalty_cards sign-out revocation cleanup-verified",0],
  ["assigned","PASS sign-in refresh own-profile cross-profile preferences menus grocery_items loyalty_cards sign-out revocation cleanup-verified",0],
  ["write","FAIL isolation-preferences cleanup-verified",0],
  ["leak","FAIL cross-profile cleanup-verified",0],
  ["lost","FAIL create cleanup-verified",0],
  ["changed","PASS sign-in refresh own-profile cross-profile preferences menus grocery_items loyalty_cards sign-out revocation FAIL cleanup-unverified",2],
])("runs and checks cleanup under simulated %s conditions", async (fault, expected, count) => {
  const accounts = simulate(fault);
  expect(await run()).toBe(expected);
  expect(accounts.size).toBe(count);
});

it("requires privilege errors on both private ledgers for anon and signed-in users", async () => {
  vi.stubEnv("ATOMIC_SWAP_ENABLED", "1");
  simulate("none");
  expect(await run()).toContain("ledgers-denied cleanup-verified");
  simulate("grant");
  expect(await run()).toBe("FAIL privileges-meal_swap_receipts_v2 cleanup-verified");
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const FOUNDER = "00000000-0000-4000-8000-0000000000a1";
const USER = "00000000-0000-4000-8000-0000000000a2";
const STAFF = "00000000-0000-4000-8000-0000000000a5";

type Call = { table: string; op: string; args: unknown[]; filters: [string, ...unknown[]][] };
const state = vi.hoisted(() => ({
  calls: [] as { table: string; op: string; args: unknown[]; filters: [string, ...unknown[]][] }[],
  rows: {} as Record<string, unknown>,
  rpcs: [] as [string, unknown][],
  bans: [] as [string, unknown][],
  banError: null as { message: string } | null,
  admin: { id: "00000000-0000-4000-8000-0000000000a1", email: "bigar1234@gmail.com" } as { id: string; email: string } | null,
}));

vi.mock("../src/adminAuth.js", async () => {
  const { HttpError } = await import("../src/http.js");
  return {
    requireDashboardAdmin: async () => {
      if (!state.admin) throw new HttpError(403, "admin_required", "Dashboard access is restricted");
      return state.admin;
    },
  };
});
vi.mock("../src/supabase.js", () => {
  /** A recording stand-in for the query builder: every chain ends in the scripted rows for "<table>:<operation>". */
  const builder = (table: string, op: string, args: unknown[]) => {
    const call = { table, op, args, filters: [] as [string, ...unknown[]][] };
    state.calls.push(call);
    // "<table>:<op>" scripts one response; "<table>:<op>:table" scripts the whole table, served like PostgREST: by
    // .range() pages and never more than 1000 rows per response (Supabase's default max rows), whatever .limit() asks.
    const result = () => {
      const whole = state.rows[`${table}:${op}:table`] as unknown[] | undefined;
      const range = call.filters.find((f) => f[0] === "range") as [string, number, number] | undefined;
      if (whole) return { data: (range ? whole.slice(range[1], range[2] + 1) : whole).slice(0, 1000), error: null, count: null };
      return { data: state.rows[`${table}:${op}`] ?? (op === "select" ? [] : null), error: null, count: null };
    };
    const chain: Record<string, unknown> = {};
    for (const method of ["eq", "in", "is", "not", "ilike", "order", "range", "limit", "select"]) {
      chain[method] = (...a: unknown[]) => { call.filters.push([method, ...a]); return chain; };
    }
    chain.maybeSingle = async () => ({ data: state.rows[`${table}:${op}:one`] ?? null, error: null });
    chain.single = async () => ({ data: state.rows[`${table}:${op}:one`] ?? null, error: null });
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return chain;
  };
  return {
    db: () => ({
      from: (table: string) => ({
        select: (...a: unknown[]) => builder(table, "select", a), insert: (...a: unknown[]) => builder(table, "insert", a),
        upsert: (...a: unknown[]) => builder(table, "upsert", a), update: (...a: unknown[]) => builder(table, "update", a),
        delete: (...a: unknown[]) => builder(table, "delete", a),
      }),
      rpc: async (name: string, params: unknown) => { state.rpcs.push([name, params]); return { data: 1, error: null }; },
      auth: { admin: { updateUserById: async (id: string, change: unknown) => { state.bans.push([id, change]); return { data: {}, error: state.banError }; } } },
    }),
    must: (result: { data: unknown; error: { message: string } | null }, what: string) => { if (result.error) throw new Error(`${what}: ${result.error.message}`); return result.data; },
  };
});
import { adminAction, adminDashboard, adminFinance, adminUsers } from "../src/adminApi.js";

const post = (body: unknown) => adminAction(new Request("https://api.example.com/api/health?admin=action", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
const did = (table: string, op: string): Call[] => state.calls.filter((c) => c.table === table && c.op === op);
const audited = () => did("admin_audit", "insert").map((c) => (c.args[0] as { action: string }).action);

beforeEach(() => {
  state.calls.length = 0; state.rpcs.length = 0; state.bans.length = 0; state.banError = null;
  state.admin = { id: FOUNDER, email: "bigar1234@gmail.com" };
  state.rows = { "profiles:select:one": { id: USER, email: "user@example.com" } };
});

describe("the founder API refuses everyone else", () => {
  it("changes nothing for an account that is not the founder", async () => {
    state.admin = null;
    for (const response of [await post({ action: "block_user", user_id: USER }), await adminUsers(new Request("https://api.example.com/api/health?admin=users")),
      await adminFinance(new Request("https://api.example.com/api/health?admin=finance"))]) expect(response.status).toBe(403);
    expect(state.calls).toEqual([]);
    expect(state.bans).toEqual([]);
  });
});

describe("the dashboard of a recipe-only service", () => {
  it("reads users, costs, errors, payments and tickets, and nothing about price collection", async () => {
    const response = await adminDashboard(new Request("https://api.example.com/api/health?admin=dashboard"));
    expect(response.status).toBe(200);
    expect(Object.keys(await response.json()).sort()).toEqual(["costs", "errors", "events", "infra", "metrics", "tickets"]);
    expect(state.rpcs.map(([name]) => name).sort()).toEqual(["admin_ai_cost_by_user", "admin_infra_metrics", "admin_metrics"]);
    expect([...new Set(state.calls.map((call) => call.table))].sort()).toEqual(["app_errors", "stripe_events", "support_tickets"]);
  });

  it("no longer resolves missing-shop requests", async () => {
    const response = await post({ action: "resolve_store_request", id: 7, status: "added" });
    expect(response.status).toBe(400);
    expect(state.calls).toEqual([]);
  });
});

describe("blocking an account", () => {
  it("bans it, ends its sessions and writes down who did it and why", async () => {
    const response = await post({ action: "block_user", user_id: USER, reason: "spam in the forum" });
    expect(response.status).toBe(200);
    expect(did("user_blocks", "upsert")[0]!.args[0]).toMatchObject({ user_id: USER, reason: "spam in the forum", blocked_by: FOUNDER });
    expect(state.bans).toEqual([[USER, { ban_duration: "876000h" }]]);
    expect(state.rpcs).toEqual([["revoke_user_sessions", { p_user: USER }]]);
    expect(audited()).toEqual(["block_user"]);
  });

  it("never blocks the founder or another administrator", async () => {
    state.rows["profiles:select:one"] = { id: FOUNDER, email: "bigar1234@gmail.com" };
    expect((await post({ action: "block_user", user_id: FOUNDER })).status).toBe(409);
    state.rows["profiles:select:one"] = { id: STAFF, email: "staff@example.com" };
    state.rows["app_admins:select:one"] = { user_id: STAFF };
    expect((await post({ action: "block_user", user_id: STAFF })).status).toBe(409);
    expect(state.bans).toEqual([]);
    expect(did("user_blocks", "upsert")).toEqual([]);
    expect(audited()).toEqual([]);
  });

  it("leaves no block record behind when the ban itself fails", async () => {
    state.banError = { message: "auth unavailable" };
    expect((await post({ action: "block_user", user_id: USER })).status).toBe(500);
    expect(did("user_blocks", "delete")).toHaveLength(1);
    expect(state.rpcs).toEqual([]);
    expect(audited()).toEqual([]);
  });

  it("refuses an unknown account and a malformed id", async () => {
    state.rows["profiles:select:one"] = null;
    expect((await post({ action: "block_user", user_id: USER })).status).toBe(404);
    expect((await post({ action: "block_user", user_id: "1 or 1=1" })).status).toBe(400);
    expect(state.bans).toEqual([]);
  });

  it("lifts the ban and removes the record when unblocking", async () => {
    expect((await post({ action: "unblock_user", user_id: USER })).status).toBe(200);
    expect(state.bans).toEqual([[USER, { ban_duration: "none" }]]);
    expect(did("user_blocks", "delete")).toHaveLength(1);
    expect(audited()).toEqual(["unblock_user"]);
  });
});

describe("roles", () => {
  it("grants tester access for a number of days, or without an end", async () => {
    await post({ action: "grant_role", user_id: USER, role: "tester", days: 30 });
    const limited = did("user_roles", "upsert")[0]!.args[0] as { role: string; expires_at: string; granted_by: string };
    expect(limited).toMatchObject({ user_id: USER, role: "tester", granted_by: FOUNDER });
    expect(Date.parse(limited.expires_at) - Date.now()).toBeGreaterThan(29 * 86400_000);
    expect(Date.parse(limited.expires_at) - Date.now()).toBeLessThan(31 * 86400_000);
    await post({ action: "grant_role", user_id: USER, role: "moderator" });
    expect(did("user_roles", "upsert")[1]!.args[0]).toMatchObject({ role: "moderator", expires_at: null });
    expect(audited()).toEqual(["grant_role", "grant_role"]);
  });

  it("revokes one role and knows no others", async () => {
    expect((await post({ action: "revoke_role", user_id: USER, role: "moderator" })).status).toBe(200);
    expect(did("user_roles", "delete")[0]!.filters).toEqual([["eq", "user_id", USER], ["eq", "role", "moderator"]]);
    expect((await post({ action: "grant_role", user_id: USER, role: "admin" })).status).toBe(400);
    expect((await post({ action: "grant_role", user_id: USER, role: "founder" })).status).toBe(400);
    expect(did("user_roles", "upsert")).toEqual([]);
  });
});

describe("the ledger", () => {
  const entry = { action: "add_finance_entry", kind: "expense", category: "hosting", vendor: "Vercel", amount: 24, currency: "USD", usd_to_eur: 0.92, occurred_on: "2026-11-03" };

  it("stores an expense in cents with its euro value at the rate given", async () => {
    state.rows["finance_entries:insert:one"] = { id: 7 };
    expect((await post(entry)).status).toBe(200);
    expect(did("finance_entries", "insert")[0]!.args[0]).toMatchObject({ kind: "expense", amount_cents: 2400, currency: "USD", eur_cents: 2208,
      occurred_on: "2026-11-03", source: "manual", created_by: FOUNDER });
    expect(audited()).toEqual(["add_finance_entry"]);
  });

  it("refuses a USD amount without a rate, fractions of a cent, a future date and unknown kinds", async () => {
    expect((await post({ ...entry, usd_to_eur: null })).status).toBe(422);
    expect((await post({ ...entry, amount: 10.005 })).status).toBe(422);
    expect((await post({ ...entry, occurred_on: "2099-01-01" })).status).toBe(422);
    expect((await post({ ...entry, amount: -5 })).status).toBe(400);
    expect((await post({ ...entry, kind: "bonus" })).status).toBe(400);
    expect((await post({ ...entry, occurred_on: "2026-13-45" })).status).toBe(400);
    expect(did("finance_entries", "insert")).toEqual([]);
  });

  it("deletes only entries typed by hand", async () => {
    state.rows["finance_entries:delete"] = [];
    expect((await post({ action: "delete_finance_entry", id: 9 })).status).toBe(404);
    expect(did("finance_entries", "delete")[0]!.filters).toContainEqual(["eq", "source", "manual"]);
    state.rows["finance_entries:delete"] = [{ id: 9, kind: "expense", eur_cents: 500 }];
    expect((await post({ action: "delete_finance_entry", id: 9 })).status).toBe(200);
    expect(audited()).toEqual(["delete_finance_entry"]);
  });

  it("saves the tax rates the founder enters and nothing outside 0-100", async () => {
    expect((await post({ action: "set_finance_settings", vat_rate_pct: 20, income_tax_rate_pct: 10, usd_to_eur: 0.92 })).status).toBe(200);
    expect(did("finance_settings", "update")[0]!.args[0]).toMatchObject({ vat_rate_pct: 20, income_tax_rate_pct: 10, usd_to_eur: 0.92 });
    expect((await post({ action: "set_finance_settings", vat_rate_pct: 120, income_tax_rate_pct: 10, usd_to_eur: null })).status).toBe(400);
    expect(did("finance_settings", "update")).toHaveLength(1);
  });

  it("reports the period, the year so far and all time from the same rows", async () => {
    state.rows["finance_entries:select:table"] = [
      { id: 3, kind: "income", category: "subscriptions", vendor: "Stripe", amount_cents: 12000, currency: "EUR", eur_cents: 12000, occurred_on: "2026-11-05", note: null, source: "manual" },
      { id: 2, kind: "expense", category: "hosting", vendor: "Vercel", amount_cents: 2400, currency: "USD", eur_cents: 2208, occurred_on: "2026-11-03", note: null, source: "manual" },
      { id: 1, kind: "expense", category: "tools", vendor: "MagicPath", amount_cents: 1000, currency: "USD", eur_cents: 920, occurred_on: "2025-12-20", note: null, source: "manual" },
    ];
    state.rows["finance_settings:select:one"] = { vat_rate_pct: "20.00", income_tax_rate_pct: "10.00", usd_to_eur: "0.920000", updated_at: "2026-11-12T00:00:00Z" };
    const response = await adminFinance(new Request("https://api.example.com/api/health?admin=finance&from=2026-11-01&to=2026-11-30"));
    const body = await response.json() as { period: { expenses_cents: number; income_cents: number; vat_cents: number }; all_time: { expenses_cents: number }; entries: unknown[]; settings: { vat_rate_pct: number } };
    expect(response.status).toBe(200);
    expect(body.entries).toHaveLength(2);
    expect(body.period).toMatchObject({ income_cents: 12000, expenses_cents: 2208, vat_cents: 2000 });
    expect(body.all_time.expenses_cents).toBe(3128);
    expect(body.settings.vat_rate_pct).toBe(20);
    expect((await adminFinance(new Request("https://api.example.com/api/health?admin=finance&from=2026-12-01&to=2026-11-01"))).status).toBe(422);
  });
});

describe("ledger totals past the API row cap", () => {
  it("sums every entry of a ledger longer than one API response", async () => {
    state.rows["finance_entries:select:table"] = Array.from({ length: 2345 }, (_, i) => ({
      id: 2345 - i, kind: "income", category: "subscriptions", vendor: "Stripe", amount_cents: 100, currency: "EUR", eur_cents: 100,
      occurred_on: "2026-11-05", note: null, source: "stripe" }));
    state.rows["finance_settings:select:one"] = { vat_rate_pct: null, income_tax_rate_pct: null, usd_to_eur: null, updated_at: "2026-11-12T00:00:00Z" };
    const response = await adminFinance(new Request("https://api.example.com/api/health?admin=finance&from=2026-11-01&to=2026-11-30"));
    const body = await response.json() as { all_time: { income_cents: number; entries: number }; truncated: boolean; entries: unknown[] };
    expect(response.status).toBe(200);
    expect(body.all_time).toMatchObject({ income_cents: 234500, entries: 2345 });
    expect(body.entries).toHaveLength(500);
    expect(body.truncated).toBe(true);
    expect(did("finance_entries", "select").length).toBeGreaterThan(2);
  });
});

describe("listing people", () => {
  it("searches by e-mail without passing wildcard characters through, and marks founder, roles and blocks", async () => {
    state.rows["profiles:select"] = [
      { id: FOUNDER, email: "bigar1234@gmail.com", display_name: null, created_at: "2026-10-27T00:00:00Z", free_plans_used: 0 },
      { id: USER, email: "user@example.com", display_name: "U", created_at: "2026-11-01T00:00:00Z", free_plans_used: 1 },
    ];
    state.rows["user_roles:select"] = [{ user_id: USER, role: "tester", expires_at: "2020-01-01T00:00:00Z" }, { user_id: USER, role: "moderator", expires_at: null }];
    state.rows["user_blocks:select"] = [{ user_id: USER, reason: "spam", blocked_at: "2026-11-10T00:00:00Z" }];
    state.rows["app_admins:select"] = [{ user_id: FOUNDER }];
    const response = await adminUsers(new Request("https://api.example.com/api/health?admin=users&q=%25ex_am(ple)%2C&page=2"));
    const body = await response.json() as { page: number; query: string; users: { id: string; is_founder: boolean; is_admin: boolean; blocked: unknown; roles: { role: string; active: boolean }[] }[] };
    expect(body.query).toBe("example");
    expect(body.page).toBe(2);
    expect(did("profiles", "select")[0]!.filters).toContainEqual(["ilike", "email", "%example%"]);
    expect(did("profiles", "select")[0]!.filters).toContainEqual(["range", 100, 149]);
    const [founder, user] = body.users;
    expect(founder).toMatchObject({ is_founder: true, is_admin: true, blocked: null, roles: [] });
    expect(user).toMatchObject({ is_founder: false, is_admin: false, blocked: { reason: "spam" } });
    expect(user!.roles).toEqual([{ role: "tester", expires_at: "2020-01-01T00:00:00Z", active: false }, { role: "moderator", expires_at: null, active: true }]);
  });
});

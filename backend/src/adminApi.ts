import { assertIsolatedPreview } from "./preview.js";
import { z } from "zod";
import { requireDashboardAdmin, type DashboardAdmin } from "./adminAuth.js";
import { financeSummary, inRange, toCents, toEurCents, type LedgerRow, type TaxSettings } from "./adminFinance.js";
import { HttpError, handle, json, readJson } from "./http.js";
import { db, must } from "./supabase.js";


/** Server-side dashboard API, never returns data without a verified admin JWT and DB grant. */
export const adminDashboard = handle(async (request) => {
  await requireDashboardAdmin(request);
  const database = db();
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();

  const [metrics, scrapers, costs, errors, events, infra, requests, tickets, glitches] = await Promise.all([
    database.rpc("admin_metrics"),
    database.rpc("admin_scraper_health", { p_days: 7 }),
    database.rpc("admin_ai_cost_by_user", { p_days: 30, p_limit: 20 }),
    database.from("app_errors").select("id, created_at, source, level, route, message, fingerprint")
      .is("resolved_at", null).order("created_at", { ascending: false }).limit(500),
    database.from("stripe_events").select("id, type, received_at, error")
      .not("error", "is", null).order("received_at", { ascending: false }).limit(20),
    database.rpc("admin_infra_metrics"),
    database.from("store_requests").select("id, chain_code, city, note, created_at")
      .eq("status", "open").order("created_at", { ascending: false }).limit(50),
    database.from("support_tickets")
      .select("id, user_id, category, tag, message, menu_id, recipe_name, app_version, device, locale, created_at")
      .eq("status", "open").order("created_at", { ascending: false }).limit(200),
    database.from("prices").select("id, observed_at, quarantine_reason, products(raw_name, chain_code)")
      .eq("quarantined", true).gte("observed_at", weekAgo).order("observed_at", { ascending: false }).limit(50),
  ]);
  return json({
    metrics: must(metrics, "admin metrics"),
    scrapers: must(scrapers, "admin scraper health"),
    costs: must(costs, "admin AI cost"),
    errors: must(errors, "admin errors"),
    events: must(events, "admin stripe failures"),
    infra: must(infra, "admin infrastructure"),
    requests: must(requests, "admin store requests"),
    tickets: must(tickets, "admin support"),
    glitches: must(glitches, "admin price glitches"),
  });
});


const UserId = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
const Role = z.enum(["tester", "moderator", "family_pack"]);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => Number.isFinite(Date.parse(`${d}T00:00:00Z`)), "invalid date");
const Rate = z.number().min(0).max(100).nullable();

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("resolve_errors"), fingerprint: z.string().min(1).max(512) }),
  z.object({ action: z.literal("resolve_store_request"), id: z.number().int().positive(), status: z.enum(["added", "rejected"]) }),
  z.object({ action: z.literal("resolve_ticket"), id: z.number().int().positive(), note: z.string().max(500).nullable() }),
  z.object({ action: z.literal("block_user"), user_id: UserId, reason: z.string().trim().max(300).nullable().optional() }),
  z.object({ action: z.literal("unblock_user"), user_id: UserId }),
  z.object({ action: z.literal("grant_role"), user_id: UserId, role: Role, days: z.number().int().min(1).max(3650).nullable().optional() }),
  z.object({ action: z.literal("revoke_role"), user_id: UserId, role: Role }),
  z.object({
    action: z.literal("add_finance_entry"), kind: z.enum(["expense", "income", "refund"]),
    category: z.string().trim().min(1).max(40), vendor: z.string().trim().min(1).max(80), amount: z.number().positive().max(1_000_000),
    currency: z.enum(["EUR", "USD"]), usd_to_eur: z.number().min(0.1).max(10).nullable().optional(), occurred_on: IsoDate,
    note: z.string().trim().max(500).nullable().optional(),
  }),
  z.object({ action: z.literal("delete_finance_entry"), id: z.number().int().positive() }),
  z.object({ action: z.literal("set_finance_settings"), vat_rate_pct: Rate, income_tax_rate_pct: Rate, usd_to_eur: z.number().min(0.1).max(10).nullable() }),
]);
type AdminAction = z.infer<typeof Action>;

/** Every role change, block and ledger edit is written down with who did it. */
async function audit(admin: DashboardAdmin, action: string, targetUserId: string | null, detail: Record<string, unknown>): Promise<void> {
  must(await db().from("admin_audit").insert({ actor_id: admin.id, action, target_user_id: targetUserId, detail }), "admin audit");
}

async function existingUser(userId: string): Promise<{ id: string; email: string | null }> {
  const profile = must(await db().from("profiles").select("id, email").eq("id", userId).maybeSingle(), "load user") as { id: string; email: string | null } | null;
  if (!profile) throw new HttpError(404, "user_not_found", "No such user");
  return profile;
}

/** Block, unblock, grant or revoke: what the founder can do to an account. Never to itself or another administrator. */
async function userAction(admin: DashboardAdmin, body: Extract<AdminAction, { user_id: string }>): Promise<void> {
  const database = db();
  const target = await existingUser(body.user_id);
  if (body.action === "block_user") {
    if (target.id === admin.id) throw new HttpError(409, "cannot_block_self", "The founder account cannot be blocked");
    const staff = must(await database.from("app_admins").select("user_id").eq("user_id", target.id).maybeSingle(), "check administrator");
    if (staff) throw new HttpError(409, "cannot_block_admin", "Remove the administrator grant before blocking this account");
    must(await database.from("user_blocks").upsert({ user_id: target.id, reason: body.reason || null, blocked_by: admin.id,
      blocked_at: new Date().toISOString() }), "record block");
    // Supabase Auth refuses sign-in and token refresh for a banned user; ~100 years is "until unblocked".
    const { error } = await database.auth.admin.updateUserById(target.id, { ban_duration: "876000h" });
    if (error) {
      await database.from("user_blocks").delete().eq("user_id", target.id);
      throw new Error(`block user: ${error.message}`);
    }
    // The access token already issued would work until it expires: end the sessions now.
    must(await database.rpc("revoke_user_sessions", { p_user: target.id }), "revoke sessions");
    await audit(admin, "block_user", target.id, { reason: body.reason || null });
  } else if (body.action === "unblock_user") {
    const { error } = await database.auth.admin.updateUserById(target.id, { ban_duration: "none" });
    if (error) throw new Error(`unblock user: ${error.message}`);
    must(await database.from("user_blocks").delete().eq("user_id", target.id), "remove block record");
    await audit(admin, "unblock_user", target.id, {});
  } else if (body.action === "grant_role") {
    const expiresAt = body.days ? new Date(Date.now() + body.days * 86400_000).toISOString() : null;
    must(await database.from("user_roles").upsert({ user_id: target.id, role: body.role, granted_by: admin.id,
      granted_at: new Date().toISOString(), expires_at: expiresAt }), "grant role");
    await audit(admin, "grant_role", target.id, { role: body.role, expires_at: expiresAt });
  } else {
    must(await database.from("user_roles").delete().eq("user_id", target.id).eq("role", body.role), "revoke role");
    await audit(admin, "revoke_role", target.id, { role: body.role });
  }
}

async function financeAction(admin: DashboardAdmin, body: Extract<AdminAction, { action: "add_finance_entry" | "delete_finance_entry" | "set_finance_settings" }>): Promise<void> {
  const database = db();
  if (body.action === "add_finance_entry") {
    const cents = toCents(body.amount);
    if (cents === null) throw new HttpError(422, "invalid_amount", "Enter a positive amount with at most two decimals");
    const eurCents = toEurCents(cents, body.currency, body.usd_to_eur);
    if (eurCents === null) throw new HttpError(422, "rate_required", "A USD entry needs the USD to EUR rate used");
    if (body.occurred_on > new Date(Date.now() + 86400_000).toISOString().slice(0, 10)) throw new HttpError(422, "future_date", "The date is in the future");
    const row = must(await database.from("finance_entries").insert({ kind: body.kind, category: body.category, vendor: body.vendor,
      amount_cents: cents, currency: body.currency, eur_cents: eurCents, occurred_on: body.occurred_on, note: body.note || null,
      source: "manual", created_by: admin.id }).select("id").single(), "add finance entry") as { id: number };
    await audit(admin, "add_finance_entry", null, { id: row.id, kind: body.kind, eur_cents: eurCents, occurred_on: body.occurred_on });
  } else if (body.action === "delete_finance_entry") {
    // Only what a person typed can be removed by a person; rows recorded from a payment provider stay.
    const removed = must(await database.from("finance_entries").delete().eq("id", body.id).eq("source", "manual").select("id, kind, eur_cents"),
      "delete finance entry") as { id: number; kind: string; eur_cents: number }[];
    if (!removed.length) throw new HttpError(404, "entry_not_found", "No such manual entry");
    await audit(admin, "delete_finance_entry", null, removed[0]!);
  } else {
    must(await database.from("finance_settings").update({ vat_rate_pct: body.vat_rate_pct, income_tax_rate_pct: body.income_tax_rate_pct,
      usd_to_eur: body.usd_to_eur, updated_at: new Date().toISOString() }).eq("singleton", true), "save finance settings");
    await audit(admin, "set_finance_settings", null, { vat_rate_pct: body.vat_rate_pct, income_tax_rate_pct: body.income_tax_rate_pct, usd_to_eur: body.usd_to_eur });
  }
}

const PAGE_SIZE = 50;

/** People: search by e-mail, with each account's roles, block and subscription. Read-only. */
export const adminUsers = handle(async (request) => {
  const admin = await requireDashboardAdmin(request);
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 80).replace(/[%_,()\\]/g, "");
  const page = Math.min(1000, Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0));
  const database = db();
  let query = database.from("profiles").select("id, email, display_name, created_at, free_plans_used", { count: "exact" })
    .order("created_at", { ascending: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (q) query = query.ilike("email", `%${q}%`);
  const result = await query;
  const profiles = must(result, "list users") as { id: string; email: string | null; display_name: string | null; created_at: string; free_plans_used: number }[];
  const ids = profiles.map((p) => p.id);
  const [roles, blocks, admins, subscriptions] = ids.length ? await Promise.all([
    database.from("user_roles").select("user_id, role, expires_at").in("user_id", ids),
    database.from("user_blocks").select("user_id, reason, blocked_at").in("user_id", ids),
    database.from("app_admins").select("user_id").in("user_id", ids),
    database.from("subscriptions").select("user_id, plan, status, current_period_end").in("user_id", ids).in("status", ["active", "trialing", "past_due"]),
  ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  const now = Date.now();
  const roleRows = must(roles, "list roles") as { user_id: string; role: string; expires_at: string | null }[];
  const blockRows = must(blocks, "list blocks") as { user_id: string; reason: string | null; blocked_at: string }[];
  const adminIds = new Set((must(admins, "list administrators") as { user_id: string }[]).map((a) => a.user_id));
  const subRows = must(subscriptions, "list subscriptions") as { user_id: string; plan: string; status: string; current_period_end: string | null }[];
  return json({
    page, page_size: PAGE_SIZE, total: result.count ?? profiles.length, query: q,
    users: profiles.map((p) => ({
      ...p,
      is_founder: p.id === admin.id,
      is_admin: adminIds.has(p.id),
      blocked: blockRows.find((b) => b.user_id === p.id) ?? null,
      roles: roleRows.filter((r) => r.user_id === p.id).map((r) => ({ role: r.role, expires_at: r.expires_at, active: !r.expires_at || Date.parse(r.expires_at) > now })),
      subscription: subRows.find((s) => s.user_id === p.id) ?? null,
    })),
  });
});

/** The ledger for a period, with the totals for that period, the year so far and all time. Read-only. */
export const adminFinance = handle(async (request) => {
  await requireDashboardAdmin(request);
  const params = new URL(request.url).searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const from = IsoDate.safeParse(params.get("from")).data ?? `${today.slice(0, 7)}-01`;
  const to = IsoDate.safeParse(params.get("to")).data ?? today;
  if (from > to) throw new HttpError(422, "invalid_range", "The period ends before it starts");
  const database = db();
  const [entries, settings, recent] = await Promise.all([
    database.from("finance_entries").select("id, kind, category, vendor, amount_cents, currency, eur_cents, occurred_on, note, source")
      .order("occurred_on", { ascending: false }).order("id", { ascending: false }).limit(10000),
    database.from("finance_settings").select("vat_rate_pct, income_tax_rate_pct, usd_to_eur, updated_at").eq("singleton", true).maybeSingle(),
    database.from("admin_audit").select("id, action, target_user_id, detail, created_at").order("created_at", { ascending: false }).limit(30),
  ]);
  const rows = must(entries, "load ledger") as (LedgerRow & { id: number; amount_cents: number; currency: string; note: string | null; source: string })[];
  const raw = must(settings, "load finance settings") as { vat_rate_pct: number | string | null; income_tax_rate_pct: number | string | null;
    usd_to_eur: number | string | null; updated_at: string } | null;
  const numeric = (value: number | string | null | undefined) => (value === null || value === undefined ? null : Number(value));
  const tax: TaxSettings = { vat_rate_pct: numeric(raw?.vat_rate_pct), income_tax_rate_pct: numeric(raw?.income_tax_rate_pct) };
  const period = inRange(rows, from, to);
  return json({
    from, to,
    settings: { ...tax, usd_to_eur: numeric(raw?.usd_to_eur), updated_at: raw?.updated_at ?? null },
    entries: (period as typeof rows).slice(0, 500),
    truncated: period.length > 500,
    period: financeSummary(period, tax),
    year_to_date: financeSummary(inRange(rows, `${today.slice(0, 4)}-01-01`, today), tax),
    all_time: financeSummary(rows, tax),
    audit: must(recent, "load audit"),
  });
});

/** Mutations are individually authorized and limited; no arbitrary SQL or table names from clients. */
export const adminAction = handle(async (request) => {
  const admin = await requireDashboardAdmin(request);
  const body = await readJson(request, Action);
  if ((body.action === "grant_role" || body.action === "revoke_role") && body.role === "family_pack") {
    // Never accept a founder request for this gated role on production.
    // Keep revocation available when the pilot has been disabled in the same QA branch.
    if (process.env.VERCEL_ENV !== "preview" ||
        (body.action === "grant_role" && process.env.FAMILY_PACK_PILOT !== "enabled")) {
      throw new HttpError(404, "pilot_disabled", "Operator pilot unavailable");
    }
    assertIsolatedPreview(process.env);
    if (body.action === "grant_role" && (!body.days || body.days > 7)) {
      throw new HttpError(400, "invalid_request", "QA operator grants must expire within seven days.");
    }
  }
  const database = db();
  if ("user_id" in body) {
    await userAction(admin, body);
  } else if (body.action === "add_finance_entry" || body.action === "delete_finance_entry" || body.action === "set_finance_settings") {
    await financeAction(admin, body);
  } else if (body.action === "resolve_errors") {
    must(await database.from("app_errors").update({ resolved_at: new Date().toISOString() })
      .eq("fingerprint", body.fingerprint).is("resolved_at", null), "resolve errors");
  } else if (body.action === "resolve_store_request") {
    must(await database.from("store_requests").update({ status: body.status, resolved_at: new Date().toISOString() })
      .eq("id", body.id).eq("status", "open"), "resolve store request");
  } else {
    must(await database.from("support_tickets")
      .update({ status: "resolved", resolved_at: new Date().toISOString(), admin_note: body.note })
      .eq("id", body.id).eq("status", "open"), "resolve support ticket");
  }
  return json({ ok: true });
});

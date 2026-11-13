import { z } from "zod";
import { requireDashboardAdmin } from "./adminAuth.js";
import { handle, json, readJson } from "./http.js";
import { db, must } from "./supabase.js";


/** Server-side dashboard API, never returns data without a verified admin JWT and DB grant. */
export const adminDashboard = handle(async (request) => {
  // The combined dashboard contains user support messages and financial records.
  // Do not grant it to billing-only staff. Split panels in a later reviewed PR.
  await requireDashboardAdmin(request, [
    "dashboard.read", "users.read", "tickets.manage",
    "billing.read", "scrapers.read", "prices.read",
  ]);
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


const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("resolve_errors"), fingerprint: z.string().min(1).max(512) }),
  z.object({ action: z.literal("resolve_store_request"), id: z.number().int().positive(), status: z.enum(["added", "rejected"]) }),
  z.object({ action: z.literal("resolve_ticket"), id: z.number().int().positive(), note: z.string().max(500).nullable() }),
]);

/** Mutations are individually authorized and limited; no arbitrary SQL or table names from clients. */
export const adminAction = handle(async (request) => {
  const body = await readJson(request, Action);
  // The server determines the required permission from the validated action, never from user input.
  const capability = body.action === "resolve_ticket" ? "tickets.manage"
    : body.action === "resolve_store_request" ? "catalog.review"
    : "scrapers.manage";
  await requireDashboardAdmin(request, capability);
  const database = db();
  if (body.action === "resolve_errors") {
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

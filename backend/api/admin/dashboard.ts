import { requireDashboardAdmin } from "../../src/adminAuth.js";
import { handle, json } from "../../src/http.js";
import { db, must } from "../../src/supabase.js";

/** Server-side dashboard API, never returns data without a verified admin JWT and DB grant. */
export const GET = handle(async (request) => {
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

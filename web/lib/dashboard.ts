import Stripe from "stripe";
import { serviceClient } from "./supabase";

export interface Metrics {
  users_total: number; users_30d: number; active_subscriptions: number;
  subscriptions_by_plan: Record<string, number>; mrr_eur: number; refunds_30d: number;
  menus_7d: number; menus_failed_7d: number; ai_cost_usd_30d: number; ai_cost_usd_per_menu_30d: number;
  open_errors_24h: number;
}
export interface ScraperHealth {
  source: string; chain_code: string; runs: number; ok: number; degraded: number; failed: number;
  success_rate: number | null; last_ok: string | null; last_error: string | null;
}
export interface UserCost {
  user_id: string | null; email: string | null; menus: number; calls: number;
  input_tokens: number; output_tokens: number; cost_usd: number;
}
export interface ErrorGroup {
  fingerprint: string; source: string; level: string; route: string | null; message: string;
  count: number; first_seen: string; last_seen: string; ids: number[];
}
export interface FailedEvent { id: string; type: string; received_at: string; error: string | null }
export interface StripeTotals { gross_eur: number; refunded_eur: number; charges: number }

/** Collapse raw error rows into one line per fingerprint, newest first. */
export function groupErrors(rows: { id: number; created_at: string; source: string; level: string; route: string | null;
  message: string; fingerprint: string }[]): ErrorGroup[] {
  const groups = new Map<string, ErrorGroup>();
  for (const r of rows) {
    const g = groups.get(r.fingerprint);
    if (!g) {
      groups.set(r.fingerprint, { fingerprint: r.fingerprint, source: r.source, level: r.level, route: r.route,
        message: r.message, count: 1, first_seen: r.created_at, last_seen: r.created_at, ids: [r.id] });
      continue;
    }
    g.count++;
    g.ids.push(r.id);
    if (r.created_at < g.first_seen) g.first_seen = r.created_at;
    if (r.created_at > g.last_seen) { g.last_seen = r.created_at; g.message = r.message; }
    if (r.level === "fatal" || (r.level === "error" && g.level === "warning")) g.level = r.level;
  }
  return [...groups.values()].sort((a, b) => b.last_seen.localeCompare(a.last_seen));
}

async function stripeTotals(): Promise<StripeTotals | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  const stripe = new Stripe(key);
  const since = Math.floor(Date.now() / 1000) - 30 * 86400;
  const totals: StripeTotals = { gross_eur: 0, refunded_eur: 0, charges: 0 };
  for await (const c of stripe.charges.list({ created: { gte: since }, limit: 100 })) {
    if (c.status !== "succeeded" || c.currency !== "eur") continue;
    totals.charges++;
    totals.gross_eur += c.amount / 100;
    totals.refunded_eur += c.amount_refunded / 100;
    if (totals.charges >= 2000) break;
  }
  return totals;
}

export async function loadDashboard() {
  const db = serviceClient();
  const [metrics, scrapers, costs, errors, events, stripe] = await Promise.all([
    db.rpc("admin_metrics"),
    db.rpc("admin_scraper_health", { p_days: 7 }),
    db.rpc("admin_ai_cost_by_user", { p_days: 30, p_limit: 20 }),
    db.from("app_errors").select("id, created_at, source, level, route, message, fingerprint")
      .is("resolved_at", null).order("created_at", { ascending: false }).limit(500),
    db.from("stripe_events").select("id, type, received_at, error")
      .not("error", "is", null).order("received_at", { ascending: false }).limit(20),
    stripeTotals().catch(() => null),
  ]);
  const failure = [metrics, scrapers, costs, errors, events].find((r) => r.error)?.error;
  if (failure) throw new Error(`dashboard query failed: ${failure.message}`);
  return {
    metrics: metrics.data as Metrics,
    scrapers: (scrapers.data ?? []) as ScraperHealth[],
    costs: (costs.data ?? []) as UserCost[],
    errors: groupErrors(errors.data ?? []),
    failedEvents: (events.data ?? []) as FailedEvent[],
    stripe,
  };
}

export async function resolveErrors(fingerprint: string) {
  const { error } = await serviceClient().from("app_errors").update({ resolved_at: new Date().toISOString() })
    .eq("fingerprint", fingerprint).is("resolved_at", null);
  if (error) throw new Error(error.message);
}

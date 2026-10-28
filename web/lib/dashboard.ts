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
export interface InfraMetrics {
  database_bytes: number;
  tables: { name: string; rows: number; bytes: number }[];
  scraper_24h: { bytes: number; proxy_bytes: number; rows_written: number; rows_unchanged: number };
  scraper_30d: { bytes: number; proxy_bytes: number };
  stores_by_chain: Record<string, number>;
  stores_without_location: number;
  open_store_requests: number;
}
export interface StoreRequest { id: number; chain_code: string | null; city: string; note: string | null; created_at: string }
export interface SupportTicket {
  id: number; user_id: string; category: string; tag: string; message: string; menu_id: string | null;
  recipe_name: string | null; app_version: string | null; device: string | null; locale: string | null; created_at: string;
}

export interface QuarantinedPrice {
  id: number; observed_at: string; quarantine_reason: string | null;
  products: { raw_name: string; chain_code: string } | null;
}

export const TICKET_TAGS = ["billing", "bad_recipe", "store_data", "app_bug", "other"] as const;

/** Open tickets per tag, billing first: money problems are answered before anything else. */
export function ticketCounts(tickets: Pick<SupportTicket, "tag">[]): [string, number][] {
  const counts = new Map<string, number>(TICKET_TAGS.map((t) => [t, 0]));
  for (const t of tickets) counts.set(t.tag, (counts.get(t.tag) ?? 0) + 1);
  return [...counts.entries()];
}

/** Bytes in the largest sensible unit, for the cost panel. */
export function formatBytes(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = Number(n);
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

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
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [metrics, scrapers, costs, errors, events, infra, requests, tickets, glitches, stripe] = await Promise.all([
    db.rpc("admin_metrics"),
    db.rpc("admin_scraper_health", { p_days: 7 }),
    db.rpc("admin_ai_cost_by_user", { p_days: 30, p_limit: 20 }),
    db.from("app_errors").select("id, created_at, source, level, route, message, fingerprint")
      .is("resolved_at", null).order("created_at", { ascending: false }).limit(500),
    db.from("stripe_events").select("id, type, received_at, error")
      .not("error", "is", null).order("received_at", { ascending: false }).limit(20),
    db.rpc("admin_infra_metrics"),
    db.from("store_requests").select("id, chain_code, city, note, created_at")
      .eq("status", "open").order("created_at", { ascending: false }).limit(50),
    db.from("support_tickets")
      .select("id, user_id, category, tag, message, menu_id, recipe_name, app_version, device, locale, created_at")
      .eq("status", "open").order("created_at", { ascending: false }).limit(200),
    db.from("prices").select("id, observed_at, quarantine_reason, products(raw_name, chain_code)")
      .eq("quarantined", true).gte("observed_at", weekAgo).order("observed_at", { ascending: false }).limit(50),
    stripeTotals().catch(() => null),
  ]);
  const failure = [metrics, scrapers, costs, errors, events, infra, requests, tickets, glitches].find((r) => r.error)?.error;
  if (failure) throw new Error(`dashboard query failed: ${failure.message}`);
  return {
    metrics: metrics.data as Metrics,
    scrapers: (scrapers.data ?? []) as ScraperHealth[],
    costs: (costs.data ?? []) as UserCost[],
    errors: groupErrors(errors.data ?? []),
    failedEvents: (events.data ?? []) as FailedEvent[],
    infra: infra.data as InfraMetrics,
    storeRequests: (requests.data ?? []) as StoreRequest[],
    tickets: (tickets.data ?? []) as SupportTicket[],
    glitches: (glitches.data ?? []) as unknown as QuarantinedPrice[],
    stripe,
  };
}

export async function resolveStoreRequest(id: number, status: "added" | "rejected") {
  const { error } = await serviceClient().from("store_requests")
    .update({ status, resolved_at: new Date().toISOString() }).eq("id", id).eq("status", "open");
  if (error) throw new Error(error.message);
}

export async function resolveTicket(id: number, note: string | null) {
  const { error } = await serviceClient().from("support_tickets")
    .update({ status: "resolved", resolved_at: new Date().toISOString(), admin_note: note })
    .eq("id", id).eq("status", "open");
  if (error) throw new Error(error.message);
}

export async function resolveErrors(fingerprint: string) {
  const { error } = await serviceClient().from("app_errors").update({ resolved_at: new Date().toISOString() })
    .eq("fingerprint", fingerprint).is("resolved_at", null);
  if (error) throw new Error(error.message);
}

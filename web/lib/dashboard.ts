import { apiBaseUrl } from "./config";
import { sessionClient } from "./supabase";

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

/** Backend owns the service-role key. The website forwards only the user's existing session.
 * The backend validates the JWT, confirmed email, dashboard allowlist AND app_admins membership.
 */
export const ADMIN_API_TIMEOUT_MS = 20_000;

export async function adminApi(path: string, body?: Record<string, unknown>): Promise<unknown> {
  const client = await sessionClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Your administrator session expired. Please sign in again.");

  // Bounded, like the board bridge: a hung API must not hold the admin page until the function's own limit.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ADMIN_API_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBaseUrl()}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "error", // the session token never follows a redirect
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401) throw new Error("Your session expired. Sign in again.");
      if (response.status === 403) throw new Error("This account is not authorized to view the dashboard.");
      throw new Error(`Dashboard backend is unavailable (HTTP ${response.status}).`);
    }
    return await response.json();
  } catch (err) {
    if (controller.signal.aborted) throw new Error("Dashboard backend did not answer in time. Try again in a minute.");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

interface AdminSnapshot {
  metrics: Metrics;
  scrapers: ScraperHealth[];
  costs: UserCost[];
  errors: { id: number; created_at: string; source: string; level: string; route: string | null; message: string; fingerprint: string }[];
  events: FailedEvent[];
  infra: InfraMetrics;
  requests: StoreRequest[];
  tickets: SupportTicket[];
  glitches: QuarantinedPrice[];
}

export async function loadDashboard() {
  // Use only the app-scoped metrics returned by the authenticated API. Never fetch or
  // display account-wide Stripe charges: the connected Stripe account hosts other products.
  const raw = await adminApi("/api/health?admin=dashboard");
  const data = raw as AdminSnapshot;
  return {
    metrics: data.metrics,
    scrapers: data.scrapers ?? [],
    costs: data.costs ?? [],
    errors: groupErrors(data.errors ?? []),
    failedEvents: data.events ?? [],
    infra: data.infra,
    storeRequests: data.requests ?? [],
    tickets: data.tickets ?? [],
    glitches: data.glitches ?? [],
  };
}

export async function resolveStoreRequest(id: number, status: "added" | "rejected") {
  await adminApi("/api/health?admin=action", { action: "resolve_store_request", id, status });
}

export async function resolveTicket(id: number, note: string | null) {
  await adminApi("/api/health?admin=action", { action: "resolve_ticket", id, note });
}

export async function resolveErrors(fingerprint: string) {
  await adminApi("/api/health?admin=action", { action: "resolve_errors", fingerprint });
}

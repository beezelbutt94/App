import { createHash, createHmac, randomUUID } from "node:crypto";
import { requireAdmin } from "./admin";
import { sessionClient } from "./supabase";

export interface BoardDraft { id: string; kind: "cmo" | "ceo"; title: string; body: string; sources: {url: string; title?: string}[];
  status: "pending" | "approved" | "rejected"; cost_status: string; created_at: string;
  costing: {total_eur: number; reference_total_bgn: number; priced_on: string; basis: string} | null }
export interface BoardSnapshot { audience: "admin"; prompt_version: string; queue: BoardDraft[];
  ceo: { metrics: { mrr_eur: number; ai_cost_usd_30d: number }; scrapers: {source: string; chain_code: string;
    runs: number; success_rate: number | null}[]; usage: {agent: string; model: string; input_tokens: number;
    output_tokens: number; cost_usd: number}[]; usage_limit: number;
    quarantined: {id: number; quarantine_reason: string; observed_at: string}[] } }

/** This module is called exclusively by server components/actions; never add it to a client component. */
export async function boardRequest(body?: Record<string, unknown>): Promise<BoardSnapshot | unknown> {
  await requireAdmin("staff.manage");
  const key = process.env.BOARD_BRIDGE_SECRET?.trim();
  if (!key || key.length < 32) throw new Error("Administrator bridge is not configured");
  const client = await sessionClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Administrator session expired");
  const path = "/api/health?admin=board", method = body ? "POST" : "GET";
  const base = new URL(process.env.ADMIN_API_BASE_URL || "https://api.koshiyam.app");
  // Credentials never follow redirects or go to an environment-supplied arbitrary origin.
  if (base.origin !== "https://api.koshiyam.app") throw new Error("Unexpected administrator API origin");
  const raw = body ? JSON.stringify(body) : "";
  const stamp = String(Date.now()), nonce = randomUUID();
  const authorization = `Bearer ${data.session.access_token}`;
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const canonical = [method, path, stamp, nonce, hash(authorization), hash(raw)].join("\n");
  const response = await fetch(`${base.origin}${path}`, { method, cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(body?.action === "draft_trend" || body?.action === "analyse_operations" ? 120_000 : 15_000),
    headers: { authorization, "content-type": "application/json", "x-board-time": stamp, "x-board-nonce": nonce,
      "x-board-signature": createHmac("sha256", key).update(canonical).digest("hex") },
    ...(body ? {body: raw} : {}) });
  if (!response.ok) throw new Error(`Board request failed (HTTP ${response.status})`);
  const result = await response.json();
  // During independent web/API deployments the old health handler may answer this URL.
  if (method === "GET" && (!result || result.audience !== "admin" || !Array.isArray(result.queue) ||
    !result.ceo || !result.ceo.metrics || !Array.isArray(result.ceo.usage) || !Array.isArray(result.ceo.scrapers) ||
    !Array.isArray(result.ceo.quarantined))) throw new Error("Board response contract is unavailable");
  return result;
}

import { createHash, createHmac, randomUUID } from "node:crypto";
import { requireAdmin } from "./admin";
import { apiBaseUrl } from "./config";
import { sessionClient } from "./supabase";

export interface BoardDraft { id: string; kind: "cmo" | "ceo"; title: string; body: string; sources: {url: string; title?: string}[];
  status: "pending" | "approved" | "rejected"; created_at: string }
/** What the board page reads. The API may send more (it once reported price collection); none of that is used. */
export interface BoardSnapshot { audience: "admin"; prompt_version: string; queue: BoardDraft[];
  ceo: { metrics: { mrr_eur: number; ai_cost_usd_30d: number }; usage: {agent: string; model: string; input_tokens: number;
    output_tokens: number; cost_usd: number}[]; usage_limit: number } }

/** This module is called exclusively by server components/actions; never add it to a client component. */
export async function boardRequest(body?: Record<string, unknown>): Promise<BoardSnapshot | unknown> {
  await requireAdmin();
  const key = process.env.BOARD_BRIDGE_SECRET?.trim();
  if (!key || key.length < 32) throw new Error("Administrator bridge is not configured");
  const client = await sessionClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Administrator session expired");
  const path = "/api/health?admin=board", method = body ? "POST" : "GET";
  const base = new URL(apiBaseUrl());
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
    !result.ceo || !result.ceo.metrics || !Array.isArray(result.ceo.usage))) throw new Error("Board response contract is unavailable");
  return result;
}

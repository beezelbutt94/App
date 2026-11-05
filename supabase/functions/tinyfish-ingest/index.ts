// PR-001: receive completed retailer runs, atomically stage raw evidence and quarantine anomalies.
// This endpoint NEVER writes to trusted products/prices or publishes allergens.
import { createClient } from "npm:@supabase/supabase-js@2.49.10";

const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" },
});
const maxBytes = 256_000;
const enc = new TextEncoder();

async function equalsSecret(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  const x = await digest(a), y = await digest(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0 && a.length === b.length;
}
function euroCents(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const cents = Math.round(raw * 100);
  if (!Number.isSafeInteger(cents) || cents < 5 || cents > 50_000 ||
      Math.abs(cents - raw * 100) > 1e-7) return null;
  return cents;
}
function validDate(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const date = new Date(raw + "T12:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) return undefined;
  return raw;
}
const origins: Record<string, string> = {
  kaufland: "https://www.kaufland.bg",
  lidl: "https://www.lidl.bg",
  billa: "https://www.billa.bg",
  metro: "https://www.metro.bg",
};
const text = (value: unknown, limit: number): string | null =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= limit
    ? value.trim() : null;

Deno.serve(async (req) => {
  if (req.method !== "POST") return respond(405, { error: "method_not_allowed" });
  const expected = Deno.env.get("TINYFISH_INGEST_SECRET");
  if (!expected || expected.length < 32) return respond(503, { error: "not_configured" });
  const supplied = req.headers.get("x-ingest-secret") ?? "";
  if (!await equalsSecret(supplied, expected)) return respond(401, { error: "unauthorized" });
  if (Number(req.headers.get("content-length") || 0) > maxBytes) return respond(413, { error: "payload_too_large" });
  if (!req.body) return respond(400, { error: "empty_body" });
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return respond(413, { error: "payload_too_large" });
      }
      chunks.push(value);
    }
  } catch { return respond(400, { error: "invalid_body" }); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let data: Record<string, unknown>;
  try {
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return respond(422, { error: "invalid_run" });
    data = parsed as Record<string, unknown>;
  } catch { return respond(400, { error: "invalid_json_or_utf8" }); }

  const runId = text(data.run_id, 128);
  const chain = text(data.chain_code, 40);
  const sourceUrl = text(data.source_url, 2048);
  const items = data.items;
  if (!runId || !/^[a-zA-Z0-9_-]{8,128}$/.test(runId) || !chain ||
      !Object.hasOwn(origins, chain) || data.status !== "COMPLETED" ||
      !sourceUrl || !Array.isArray(items) || items.length > 1000)
    return respond(422, { error: "invalid_run" });
  let url: URL;
  try { url = new URL(sourceUrl); } catch { return respond(422, { error: "invalid_source" }); }
  if (url.protocol !== "https:" || url.origin !== origins[chain] || url.username ||
      url.password || url.port || url.hash)
    return respond(422, { error: "invalid_source" });

  const validated: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem))
      return respond(422, { error: "invalid_item" });
    const item = rawItem as Record<string, unknown>;
    const code = text(item.external_code, 128);
    const name = text(item.name, 300);
    const price = euroCents(item.price_eur);
    const from = validDate(item.valid_from);
    const to = validDate(item.valid_to);
    if (!code || !name || price === null || from === undefined || to === undefined)
      return respond(422, { error: "invalid_item" });
    if (seen.has(code)) return respond(422, { error: "duplicate_external_code" });
    seen.add(code);
    // Preserve the original observation; evidence remains unverified until reviewed.
    validated.push({ external_code: code, name, price_cents: price,
      valid_from: from, valid_to: to, raw_item: item });
  }
  const apiUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!apiUrl || !serviceKey) return respond(503, { error: "database_not_configured" });
  const db = createClient(apiUrl, serviceKey, { auth: { persistSession: false } });
  const { data: result, error } = await db.rpc("pr001_stage_tinyfish_run", {
    p_run_id: runId, p_chain_code: chain, p_source_url: sourceUrl, p_items: validated,
  });
  if (error) {
    if (error.code === "23505") return respond(409, { error: "run_id_conflict" });
    if (error.code === "22023" || error.code === "22007" || error.code === "22008")
      return respond(422, { error: "invalid_run_or_item" });
    return respond(503, { error: "ingestion_unavailable" });
  }
  const payload = result as { accepted?: number; quarantined?: number; state?: string; duplicate?: boolean } | null;
  if (!payload) return respond(503, { error: "ingestion_unavailable" });
  return respond(payload.duplicate ? 200 : 202,
    { run_id: runId, accepted: payload.accepted ?? validated.length,
      quarantined: payload.quarantined ?? 0, duplicate: payload.duplicate === true,
      state: payload.state ?? "pending_review" });
});

// Server-to-server intake of COMPLETED TinyFish run results.
// Staging only until integration tests and DB reconciliation are complete.
// Secret: TINYFISH_INGEST_SECRET (separate from TinyFish API key).
import { createClient } from "npm:@supabase/supabase-js@2.49.10";

const cors = { "content-type": "application/json", "cache-control": "no-store" };
const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });
const maxBytes = 256_000;
const enc = new TextEncoder();
async function equalsSecret(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  const x = await digest(a), y = await digest(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0 && a.length === b.length;
}
Deno.serve(async (req) => {
  if (req.method !== "POST") return respond(405, { error: "method_not_allowed" });
  const expected = Deno.env.get("TINYFISH_INGEST_SECRET");
  if (!expected || expected.length < 32) return respond(503, { error: "not_configured" });
  const supplied = req.headers.get("x-ingest-secret") ?? "";
  if (!await equalsSecret(supplied, expected)) return respond(401, { error: "unauthorized" });
  if (Number(req.headers.get("content-length") || 0) > maxBytes) return respond(413, { error: "payload_too_large" });
  // Stream with a hard cap: req.text() would allocate the entire attacker-supplied body.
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
  } catch {
    return respond(400, { error: "invalid_body" });
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let raw: string;
  try { raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return respond(400, { error: "invalid_utf8" }); }
  let data: Record<string, unknown>;
  try { const parsed: unknown = JSON.parse(raw); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return respond(422, { error: "invalid_run" }); data = parsed as Record<string, unknown>; } catch { return respond(400, { error: "invalid_json" }); }
  const runId = data.run_id;
  const chain = data.chain_code;
  const items = data.items;
  if (typeof runId !== "string" || !/^[a-zA-Z0-9_-]{8,128}$/.test(runId) ||
      typeof chain !== "string" || !/^[a-z0-9_-]{2,40}$/.test(chain) ||
      data.status !== "COMPLETED" || !Array.isArray(items) || items.length > 1000)
    return respond(422, { error: "invalid_run" });
  // Reject the entire batch if any price is nonsensical; never trust model-extracted prices.
  const validated = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return respond(422, { error: "invalid_item" });
    const i = item as Record<string, unknown>;
    if (typeof i.external_code !== "string" || !i.external_code.trim() || i.external_code.length > 128 ||
        typeof i.name !== "string" || !i.name.trim() || i.name.length > 300 ||
        typeof i.price_eur !== "number" || !Number.isFinite(i.price_eur) ||
        i.price_eur <= 0 || i.price_eur > 10000 ||
        !Number.isSafeInteger(Math.round(i.price_eur * 100)) ||
        Math.abs(i.price_eur * 100 - Math.round(i.price_eur * 100)) > 1e-7)
      return respond(422, { error: "invalid_item" });
    if (seen.has(i.external_code)) return respond(422, { error: "duplicate_external_code" });
    seen.add(i.external_code);
    validated.push({ external_code: i.external_code, name: i.name.trim(), price_eur: i.price_eur });
  }
  // Quarantine by design: do not insert directly into trusted prices.
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return respond(503, { error: "database_not_configured" });
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await db.from("tinyfish_ingestion_batches").insert({
    run_id: runId, chain_code: chain, status: validated.length ? "pending_review" : "empty",
    item_count: validated.length, payload: validated,
  });
  if (error?.code === "23505") return respond(409, { error: "run_already_received", run_id: runId });
  if (error) return respond(503, { error: "ingestion_unavailable" });
  return respond(202, { run_id: runId, accepted: validated.length, state: validated.length ? "pending_review" : "empty" });
});

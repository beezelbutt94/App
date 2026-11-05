/** GET /api/cron/promo-delta — cheap HEAD-only change detection, no scraping/LLM.
 *
 * Requires both CRON_SECRET (standard Vercel bearer token) and an explicit
 * PROMO_DELTA_ENABLED=1 release gate. Sources are curator-added, disabled by
 * default, and restricted to our exact approved retailer hosts.
 *
 * This queues capture intent only. A separate durable worker MUST consume and
 * authorize actual Firecrawl/TinyFish provider calls. Do not wait for AI here.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "../../src/supabase.js";
import { env } from "../../src/env.js";
import { json } from "../../src/http.js";
import { probePromoHeaders, shouldEnqueueProbe, approvedPromoUrl } from "../../src/finops/promoDelta.js";

export const config = { maxDuration: 30 };
const MAX_SOURCES = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

type Source = {
  source_id: string;
  chain_code: string;
  source_url: string;
  etag: string | null;
  last_modified: string | null;
  last_enqueued_at: string | null;
};

function authorized(value: string | null): boolean {
  const expected = `Bearer ${env().CRON_SECRET}`;
  return timingSafeEqual(
    createHash("sha256").update(value ?? "").digest(),
    createHash("sha256").update(expected).digest(),
  );
}

export async function GET(request: Request): Promise<Response> {
  if (!authorized(request.headers.get("authorization"))) return json({ error: "unauthorized" }, 401);
  if (process.env.PROMO_DELTA_ENABLED !== "1") return json({ status: "disabled", queued: 0 });
  try {
    const client = db();
    const { data, error } = await client.from("promo_delta_sources")
      .select("source_id,chain_code,source_url,etag,last_modified,last_enqueued_at")
      .eq("enabled", true).order("source_id").limit(MAX_SOURCES + 1);
    if (error) throw error;
    const sources = (data ?? []) as Source[];
    if (sources.length > MAX_SOURCES) return json({ error: "too_many_sources" }, 503);
    let queued = 0;
    let unchanged = 0;
    let unknown = 0;
    let errors = 0;
    const now = new Date();
    for (const source of sources) {
      // Even an incorrect or compromised DB URL cannot make this probe fetch
      // localhost, an arbitrary foreign host or an HTTP downgrade.
      if (!approvedPromoUrl(source.source_url)) {
        errors++;
        continue;
      }
      const probe = await probePromoHeaders(source.source_url, {
        etag: source.etag, lastModified: source.last_modified,
      });
      if (probe.outcome === "error") errors++;
      if (probe.outcome === "unknown") unknown++;
      if (probe.outcome === "unchanged") unchanged++;
      const enqueue = shouldEnqueueProbe(probe, source.last_enqueued_at, now);
      if (enqueue) {
        // A stable validator gets a fresh reconciliation at most once a week;
        // changed validators can enqueue immediately. A unique DB index makes
        // retries and overlapping cron invocations idempotent.
        const week = Math.floor(now.getTime() / (7 * DAY_MS));
        const observationKey = createHash("sha256").update(JSON.stringify([
          source.source_id, source.source_url, probe.etag, probe.lastModified, week,
        ])).digest("hex");
        const reason = probe.outcome === "changed" ? "changed" :
          probe.outcome === "initial" ? "initial" : "weekly_reconciliation";
        const { error: enqueueError } = await client.from("promo_capture_jobs").upsert(
          {
            source_id: source.source_id,
            observation_key: observationKey,
            reason,
            source_etag: probe.etag,
            source_last_modified: probe.lastModified,
            status: "queued",
          },
          { onConflict: "source_id,observation_key", ignoreDuplicates: true },
        );
        if (enqueueError) {
          errors++;
          continue; // Don't advance validator state after failed durable enqueue.
        }
        queued++;
      }
      const { error: updateError } = await client.from("promo_delta_sources").update({
        etag: probe.outcome !== "error" ? probe.etag : source.etag,
        last_modified: probe.outcome !== "error" ? probe.lastModified : source.last_modified,
        last_checked_at: now.toISOString(),
        last_outcome: probe.outcome,
        last_http_status: probe.httpStatus,
        ...(enqueue ? { last_enqueued_at: now.toISOString() } : {}),
      }).eq("source_id", source.source_id);
      if (updateError) errors++;
    }
    return json({ status: errors ? "degraded" : "ok", checked: sources.length, queued,
      unchanged, unknown, errors });
  } catch {
    // Fail closed. Never expose secrets, provider credentials or raw HTML.
    return json({ error: "promo_delta_probe_failed" }, 503);
  }
}

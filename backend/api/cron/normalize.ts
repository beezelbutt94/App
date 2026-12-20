/**
 * GET /api/cron/normalize — Vercel cron (daily). Sends products the rule-based matcher could not
 * map or size to the AI Data Structurer, in batches, and stores confident results.
 */
import { structureProducts } from "../../src/ai/agents.js";
import { aiUnavailable } from "../../src/ai/client.js";
import { env } from "../../src/env.js";
import { HttpError, json } from "../../src/http.js";
import { loadIngredients } from "../../src/planner/data.js";
import { db, must } from "../../src/supabase.js";
import { reportError } from "../../src/observability.js";
import { createMarketingDraft } from "../../src/board/admin.js";
import { createHash, timingSafeEqual } from "node:crypto";

export const config = { maxDuration: 300 };

const BATCH = 80;
const MAX_BATCHES = 3;
const MIN_CONFIDENCE = 0.7;

export async function GET(request: Request): Promise<Response> {
  const hash = (s: string) => createHash("sha256").update(s).digest();
  if (!timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${env().CRON_SECRET}`))) {
    return json({ error: "unauthorized" }, 401);
  }
  try {
    if (new URL(request.url).searchParams.get("job") === "board") {
      if (process.env.BOARD_CMO_SCHEDULED !== "1") return json({status: "disabled"});
      const result = await createMarketingDraft({ dryRun: process.env.BOARD_CMO_DRY_RUN !== "0" });
      const status = result.status === "pending" ? "queued_for_admin_review" : result.status;
      console.info("Board brochure run", { status, published: false, aiCalls: 0 });
      return json({ status });
    }
    // Never spend on AI product enrichment without an explicit FinOps opt-in.
    // The rule-based price ingestion remains independent and all products stay queued.
    if (process.env.AI_NORMALIZATION_ENABLED !== "1") {
      return json({ status: "disabled", reason: "ai_normalization_not_enabled" });
    }
    return json(await normalizeBatches());
  } catch (err) {
    if (new URL(request.url).searchParams.get("job") === "board") {
      await reportError(err, { route: "cron/normalize?job=board" });
      if (err instanceof HttpError && err.status === 429) {
        return json({ error: "Board daily limit reached" }, 429);
      }
      return json({ error: "Board draft unavailable" }, 503);
    }
    // No AI credit or provider: the rule-based matcher keeps working and nothing is lost (products stay queued).
    // Record one warning instead of a daily error, and report success so the cron is not retried in a loop.
    if (aiUnavailable(err)) {
      await reportError(err, { route: "cron/normalize", level: "warning", extra: { skipped: "ai_unavailable" } });
      return json({ status: "skipped", reason: "ai_unavailable" });
    }
    await reportError(err, { route: "cron/normalize" });
    return json({ error: "normalisation failed" }, 500);
  }
}

async function normalizeBatches(): Promise<{ processed: number; mapped: number }> {
  const catalog = [...(await loadIngredients()).values()];
  let processed = 0;
  let mapped = 0;
  for (let b = 0; b < MAX_BATCHES; b++) {
    const rows = must(await db().rpc("products_needing_normalization", { p_limit: BATCH }), "queue") as
      { id: string; chain_code: string; raw_name: string; price_eur: number | null }[];
    if (!rows.length) break;
    const results = await structureProducts(
      rows.map((r, index) => ({ index, chain: r.chain_code, name: r.raw_name, priceEur: r.price_eur === null ? null : Number(r.price_eur) })),
      catalog,
    );
    const byIndex = new Map(results.map((r) => [r.index, r]));
    const now = new Date().toISOString();
    for (const [index, row] of rows.entries()) {
      const r = byIndex.get(index);
      const confident = r && r.confidence >= MIN_CONFIDENCE && r.ingredientId && r.packSize && r.packSize > 0;
      const base = catalog.find((c) => c.id === r?.ingredientId)?.baseUnit ?? null;
      const { error } = await db().from("products").update(
        confident
          ? { ingredient_id: r.ingredientId, pack_size: r.packSize, pack_unit: base, normalized_by: "ai", normalized_at: now,
              is_low_quality: r.lowQuality, quality_score: r.qualityScore, low_quality_reason: r.lowQuality ? r.reason : null }
          : // Not food, or not sure: park it for 30 days (rules may still map it later).
            { normalized_at: now },
      ).eq("id", row.id);
      if (error) {
        // Left unnormalized: the next run picks the product up again.
        await reportError(error, { route: "cron/normalize:update", extra: { productId: row.id } });
        continue;
      }
      processed++;
      if (confident) mapped++;
    }
  }
  return { processed, mapped };
}

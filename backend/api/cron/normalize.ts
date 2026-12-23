/**
 * GET /api/cron/normalize?job=board — Vercel cron (weekly): a marketing draft for the administrator's review queue.
 *
 * GET /api/cron/normalize — the product normaliser of the former price pipeline: it sends products the rule-based
 * matcher could not map or size to the AI Data Structurer and stores confident results. КоШиЯм plans recipes only,
 * so it is no longer scheduled (vercel.json); it answers only with the cron secret and does nothing unless
 * AI_NORMALIZATION_ENABLED=1.
 */
import { structureProducts } from "../../src/ai/agents.js";
import { aiUnavailable } from "../../src/ai/client.js";
import { env } from "../../src/env.js";
import { json } from "../../src/http.js";
import { mappingProblem } from "../../src/domain/productChecks.js";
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
      await createMarketingDraft();
      // Operational status only; CMO content stays in the protected admin queue.
      return json({status: "queued_for_admin_review"});
    }
    // Never spend on AI product enrichment without an explicit FinOps opt-in.
    // The rule-based price ingestion remains independent and all products stay queued.
    if (process.env.AI_NORMALIZATION_ENABLED !== "1") {
      return json({ status: "disabled", reason: "ai_normalization_not_enabled" });
    }
    return json(await normalizeBatches());
  } catch (err) {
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

async function normalizeBatches(): Promise<{ processed: number; mapped: number; refused: number }> {
  const catalog = [...(await loadIngredients()).values()];
  let processed = 0;
  let mapped = 0;
  let refused = 0;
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
      const ingredient = catalog.find((c) => c.id === r?.ingredientId);
      const sure = r && r.confidence >= MIN_CONFIDENCE && ingredient && r.packSize && r.packSize > 0;
      // The model reads names well, but allergens and pack sizes are checked here: a "хляб с орехи" filed as plain
      // bread would reach households avoiding nuts, and a wrong pack size misprices every menu that buys it.
      const problem = sure ? mappingProblem(row.raw_name, r.packSize!, ingredient) : null;
      if (problem) refused++;
      const confident = sure && !problem;
      const { error } = await db().from("products").update(
        confident
          ? { ingredient_id: ingredient.id, pack_size: r.packSize, pack_unit: ingredient.baseUnit, normalized_by: "ai", normalized_at: now,
              is_low_quality: r.lowQuality, quality_score: r.qualityScore, low_quality_reason: r.lowQuality ? r.reason : null }
          : // Not food, not sure, or refused above: park it for 30 days (rules may still map it later).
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
  return { processed, mapped, refused };
}

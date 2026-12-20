import { brochureDraft } from "./brochureDraft.js";
import { sofiaToday } from "../brochures.js";
import { z } from "zod";
import { structuredCall } from "../ai/client.js";
import { BOARD_PROMPTS, BOARD_PROMPT_VERSION } from "../ai/boardPrompts.js";
import { requireDashboardAdmin } from "../adminAuth.js";
import { handle, HttpError, json, readJson } from "../http.js";
import { db, must } from "../supabase.js";
import { verifyBoardBridge } from "./bridge.js";
import { searchFoodTrends } from "./tinyfish.js";
import { costTrend, costingItemsSchema, localCostingContext } from "./costing.js";
import { expertAdvice } from "./experts.js";

/** LLM output is plain text only. No HTML or executable Markdown is rendered in the dashboard. */
const Draft = z.object({ title: z.string().min(5).max(180), body: z.string().min(50).max(8000) });
const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("draft_trend") }),
  z.object({ action: z.literal("analyse_operations") }),
  z.object({ action: z.literal("review_draft"), id: z.string().uuid(), decision: z.enum(["approved", "rejected"]) }),
]);

export const boardAdmin = handle(async (request) => {
  // No caller-supplied is_admin/user_metadata claim. Current account + immutable DB grant must agree.
  await requireDashboardAdmin(request);
  const raw = request.method === "POST" ? await request.clone().text() : "";
  if (raw.length > 4096) throw new HttpError(413, "too_large", "Administrator request too large");
  const nonce = verifyBoardBridge(request, raw);
  const database = db();
  // Replay protection applies to reads and writes; unique nonce is consumed atomically before any work.
  const claimed = await database.from("board_request_nonces").insert({ nonce });
  if (claimed.error) throw new HttpError(409, "board_request_replayed", "Administrator request could not be claimed");
  if (request.method === "GET") {
    const [queue, metrics, scrapers, usage, glitches] = await Promise.all([
      database.from("board_content_drafts").select("id, kind, title, body, sources, status, cost_status, costing, created_at").order("created_at", { ascending: false }).limit(30),
      database.rpc("admin_metrics"), database.rpc("admin_scraper_health", { p_days: 7 }),
      database.from("ai_usage").select("agent, model, input_tokens, output_tokens, cost_usd, created_at")
        .gte("created_at", new Date(Date.now() - 86400_000).toISOString()).limit(1000),
      database.from("prices").select("id, quarantine_reason, observed_at").eq("quarantined", true)
        .order("observed_at", { ascending: false }).limit(30),
    ]);
    // CEO metrics are deterministic aggregates. No model needs credentials or user-level financial data.
    return json({ audience: "admin", prompt_version: BOARD_PROMPT_VERSION,
      queue: must(queue, "board queue"), ceo: { metrics: must(metrics, "board metrics"),
        scrapers: must(scrapers, "board scraper health"), usage: must(usage, "board usage"),
        usage_limit: 1000, quarantined: must(glitches, "board quarantine") } });
  }
  const body = await readJson(request, Action);
  if (body.action === "analyse_operations") return json(await createOperationsBriefing(), 201);
  if (body.action === "review_draft") {
    const reviewed = must(await database.from("board_content_drafts").update({ status: body.decision,
      reviewed_at: new Date().toISOString() }).eq("id", body.id).eq("status", "pending").select("id"), "review draft");
    if (!reviewed?.length) throw new HttpError(409, "already_reviewed", "Draft is missing or already reviewed");
    return json({ status: body.decision, published: false });
  }
  return json(await createMarketingDraft(), 201);
});

/** Internal job; invoke only after a dashboard gate or the independently verified cron credential. */
export async function createMarketingDraft(options?: { dryRun: boolean }) {
  const database = db();
  // This scheduled path is deterministic. It cannot reach TinyFish or an AI provider.
  if (options) {
    const today = sofiaToday();
    const result = await database.from("media_library")
      .select("kind,status,source_url,source_label,description,valid_from,valid_to")
      .eq("kind", "brochure").eq("status", "published")
      .lte("valid_from", today).gte("valid_to", today)
      .order("valid_from", { ascending: false }).order("source_url").limit(200);
    const rows = must(result, "read current brochures") as unknown[] | null;
    const draft = (rows ?? []).map(row => brochureDraft(row, today)).find(d => d !== null);
    if (!draft) return { status: "no_verified_issue", published: false };
    Draft.parse(draft);
    const existing = must(await database.from("board_content_drafts")
      .select("id").eq("id", draft.id).maybeSingle(), "check draft identity");
    if (existing) return { status: "duplicate", published: false };
    if (options.dryRun) return { status: "dry_run", published: false };
    const slot = must(await database.rpc("board_claim_cmo_run"), "claim marketing run");
    if (!slot) throw new HttpError(429, "board_daily_limit", "Daily board limit reached");
    for (let attempt = 0; attempt < 3; attempt++) {
      if (sofiaToday() !== today) throw new Error("Brochure day changed during processing");
      // The board primary key arbitrates concurrent retries. Never update a reviewed draft.
      const saved = await database.from("board_content_drafts").insert(draft);
      if (!saved.error) return { id: draft.id, status: "pending", published: false };
      if (saved.error.code === "23505") return { status: "duplicate", published: false };
      if (attempt === 2 || (saved.status !== 429 && saved.status !== 0 && saved.status < 500)) {
        throw new Error("Could not save board brochure draft");
      }
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
    throw new Error("Board draft retries exhausted");
  }
  // Atomic DB slot, not a count-then-insert race. Daily cap also bounds provider/token costs.
  const runId = must(await database.rpc("board_claim_cmo_run"), "claim marketing run") as string | null;
  if (!runId) throw new HttpError(429, "board_daily_limit", "The daily marketing draft limit has been reached");
  try {
    const sources = await searchFoodTrends();
    if (!sources.length) throw new HttpError(409, "no_trends", "No usable public trend sources found");
    const today = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Sofia"}).format(new Date());
    const context = await localCostingContext(today);
    const draft = await structuredCall({ schema: Draft.extend({ingredients: costingItemsSchema(context.pricedIds)}), system: BOARD_PROMPTS.cmo,
      user: JSON.stringify({ locale: "bg", city: "Varna", cost_status: "uncosted",
        instruction: "Do not claim a numeric cost or retailer availability in prose. Return ingredients only when the public source contains a recipe and its raw quantities; otherwise return an empty ingredient list. Code will independently cost it.",
        priced_catalogue: context.pricedIds.map((id) => { const i = context.ingredients.get(id)!;
          return { id, name: i.nameBg, recipe_unit: i.baseUnit === "pc" ? "pc" : i.baseUnit === "kg" ? "g" : "ml" }; }),
        untrusted_sources: sources }), effort: "low", maxTokens: 2500, timeoutMs: 45_000, usage: { agent: "cmo" } });
    const costing = await costTrend(draft.ingredients, context, today);
    const cost_status = costing ? "modelled" : "uncosted";
    must(await database.from("board_content_drafts").insert({ id: runId, title: draft.title, body: draft.body, sources,
      status: "pending", cost_status, costing, prompt_version: BOARD_PROMPT_VERSION }), "queue marketing draft");
    return { id: runId, status: "pending", cost_status, published: false };
  } catch (err) {
    // The slot stays consumed on failure to prevent unbounded paid retries.
    throw err;
  }
}

async function createOperationsBriefing() {
  const database = db();
  const id = must(await database.rpc("board_claim_cmo_run"), "claim expert briefing") as string | null;
  if (!id) throw new HttpError(429, "board_daily_limit", "The daily expert briefing limit has been reached");
  const [metrics, scrapers, quarantine] = await Promise.all([database.rpc("admin_metrics"),
    database.rpc("admin_scraper_health", {p_days: 7}),
    database.from("prices").select("id", {count: "exact", head: true}).eq("quarantined", true)]);
  if (quarantine.error) throw new Error("Could not verify quarantine count");
  const advice = await expertAdvice("ceo", {metrics: must(metrics, "CEO metrics"),
    scraper_health: must(scrapers, "CEO scraper health"), quarantined_count: quarantine.count,
    release_status: "HOLD until exact signed APK/device acceptance is evidenced"});
  const body = "Operational recommendations require human review. No changes have been executed.\n\n" + advice.join("\n\n");
  must(await database.from("board_content_drafts").insert({id, kind: "ceo", title: "CEO operational briefing",
    body, sources: [], status: "pending", cost_status: "uncosted", prompt_version: BOARD_PROMPT_VERSION}), "queue CEO briefing");
  return {id, status: "pending", published: false};
}

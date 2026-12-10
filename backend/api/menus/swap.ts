/**
 * POST /api/menus/swap  { menu_id, day, meal_index, reason: "too_difficult" | "too_expensive" | "dislike_taste" }
 *
 * Replaces one meal. The Chef reuses leftovers from the existing shopping list first and spends
 * only the unspent budget; the allergy/diet safety net checks the new recipe; the shopping list,
 * totals and cost breakdown are updated in place (ticked-off items are never removed).
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withAiDeadline } from "../../src/ai/client.js";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { PlanningError } from "../../src/planner/generate.js";
import { loadPreferences } from "../../src/planner/data.js";
import { requireLabelService } from "../../src/planner/labelInventory.js";
import { swapMeal } from "../../src/planner/swap.js";
import { db, must, requireUser } from "../../src/supabase.js";

export const config = { maxDuration: 120 };

const SWAPS_PER_MENU = { free: 3, premium: 20 };
const SWAPS_PER_DAY = 30;

const Body = z.object({
  menu_id: z.string().uuid(),
  day: z.number().int().min(0).max(30),
  meal_index: z.number().int().min(0).max(4),
  reason: z.enum(["too_difficult", "too_expensive", "dislike_taste"]),
  // "book": replace the meal with draft_id from the user's own recipe book.
  source: z.enum(["generated", "book"]).default("generated"),
  draft_id: z.string().uuid().optional(),
}).refine((b) => b.source === "generated" || b.draft_id !== undefined, { message: "draft_id is required for a recipe from the book" });

const sofiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());

type SwapClaim = "claimed" | "busy" | "menu_limit" | "day_limit" | "not_found";

/** PostgREST could not find the RPC: the lease migration (20261206090000) is not applied to this database yet. */
const missingFunction = (error: { code?: string } | null) => error?.code === "PGRST202" || error?.code === "42883";

const limitReached = (premium: boolean, limit: number) => new HttpError(premium ? 429 : 402,
  premium ? "swap_limit" : "subscription_required", `This menu has used its ${limit} swaps${premium ? "" : "; subscribe for more"}`);

/**
 * Before the lease migration is applied: the original count checks, with query errors treated as failures. They are
 * not serialized; the lease (claim_menu_swap) is what makes the limits and the menu update safe under concurrency.
 */
async function legacyLimits(menuId: string, userId: string, premium: boolean, limit: number) {
  const [perMenu, today] = await Promise.all([
    db().from("menu_swaps").select("id", { count: "exact", head: true }).eq("menu_id", menuId).eq("user_id", userId),
    db().from("menu_swaps").select("id", { count: "exact", head: true }).eq("user_id", userId)
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString()),
  ]);
  if (perMenu.error || today.error) throw new Error(`count swaps: ${(perMenu.error ?? today.error)!.message}`);
  if ((perMenu.count ?? 0) >= limit) throw limitReached(premium, limit);
  if ((today.count ?? 0) >= SWAPS_PER_DAY) throw new HttpError(429, "rate_limited", "Daily swap limit reached");
}

export const POST = handle(async (request) => {
  const started = Date.now();
  const user = await requireUser(request);
  const body = await readJson(request, Body);

  // Before any database call: a refusal for missing pack-label evidence uses no swap and takes no lease.
  const prefs = await loadPreferences(user.id);
  if (prefs) requireLabelService(prefs);

  const premium = must(await db().rpc("has_active_subscription", { uid: user.id }), "subscription check") === true;
  const limit = premium ? SWAPS_PER_MENU.premium : SWAPS_PER_MENU.free;

  // One swap per menu at a time: the limits are counted and the menu is rewritten under this lease.
  const lease = randomUUID();
  const claim = await db().rpc("claim_menu_swap", {
    p_menu: body.menu_id, p_user: user.id, p_lease: lease, p_menu_limit: limit, p_day_limit: SWAPS_PER_DAY,
  });
  const leased = !missingFunction(claim.error);
  if (!leased) {
    await legacyLimits(body.menu_id, user.id, premium, limit);
  } else {
    const outcome = must(claim, "claim swap") as SwapClaim;
    if (outcome === "not_found") throw new HttpError(404, "not_found", "Menu not found");
    if (outcome === "busy") throw new HttpError(409, "swap_in_progress", "Another meal of this menu is being swapped");
    if (outcome === "menu_limit") throw limitReached(premium, limit);
    if (outcome === "day_limit") throw new HttpError(429, "rate_limited", "Daily swap limit reached");
    if (outcome !== "claimed") throw new Error(`claim swap: unexpected outcome ${String(outcome)}`);
  }

  try {
    // AI calls stop 20 s before the platform would stop the function, so the lease is released and the user told.
    const result = await withAiDeadline(started + (config.maxDuration - 20) * 1000, () => swapMeal({
      userId: user.id, menuId: body.menu_id, day: body.day, mealIndex: body.meal_index, reason: body.reason, today: sofiaToday(),
      ...(body.source === "book" ? { draftId: body.draft_id } : {}),
    }));
    const used = await db().from("menu_swaps").select("id", { count: "exact", head: true })
      .eq("menu_id", body.menu_id).eq("user_id", user.id);
    return json({
      menu_id: body.menu_id,
      recipe: result.recipe,
      extra_cost_eur: result.extraCostEur,
      total_cost_eur: result.totalCostEur,
      swaps_left: used.error ? null : Math.max(0, limit - (used.count ?? 0)),
    });
  } catch (err) {
    if (err instanceof PlanningError) throw new HttpError(422, "swap_failed", err.message, err.details);
    throw err;
  } finally {
    // An unreleased lease (release failed or the function was stopped) expires on its own after 150 s.
    if (leased) await db().rpc("release_menu_swap", { p_menu: body.menu_id, p_lease: lease }).then(() => undefined, () => undefined);
  }
});

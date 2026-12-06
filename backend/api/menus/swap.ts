/**
 * POST /api/menus/swap  { menu_id, day, meal_index, reason: "too_difficult" | "too_expensive" | "dislike_taste" }
 *
 * Replaces one meal. The Chef reuses leftovers from the existing shopping list first and spends
 * only the unspent budget; the allergy/diet safety net checks the new recipe; the shopping list,
 * totals and cost breakdown are updated in place (ticked-off items are never removed).
 */
import { z } from "zod";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { PlanningError } from "../../src/planner/generate.js";
import { loadPreferences } from "../../src/planner/data.js";
import { requireLabelService } from "../../src/planner/labelInventory.js";
import { swapApplied, swapReceipt, type Receipt } from "../../src/planner/atomicSwap.js";
import { swapMeal } from "../../src/planner/swap.js";
import { db, must, requireUser } from "../../src/supabase.js";

export const config = { maxDuration: 120 };

const SWAPS_PER_MENU = { free: 3, premium: 20 };
const SWAPS_PER_DAY = 30;

const Body = z.object({
  menu_id: z.string().uuid(),
  request_id: z.string().uuid().optional(),
  expected_recipe_id: z.string().min(1).max(250).optional(),
  day: z.number().int().min(0).max(30),
  meal_index: z.number().int().min(0).max(4),
  reason: z.enum(["too_difficult", "too_expensive", "dislike_taste"]),
  // "book": replace the meal with draft_id from the user's own recipe book.
  source: z.enum(["generated", "book"]).default("generated"),
  draft_id: z.string().uuid().optional(),
}).refine((b) => b.source === "generated" || b.draft_id !== undefined, { message: "draft_id is required for a recipe from the book" });

const sofiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  // The web proxy sends its verified account. Direct clients use the bearer alone.
  const displayed = request.headers.get("x-koshiyam-user");
  if (displayed !== null && displayed !== user.id) throw new HttpError(409, "account_changed", "Reload the app and check the active account.");
  const body = await readJson(request, Body);

  const receipt = swapReceipt(body, request.method === "PUT");
  // Acknowledge the commit without disclosing an old dish, price or allowance.
  // Preferences may have changed since the first request.
  const applied = () => json({ menu_id: body.menu_id, request_id: body.request_id, replayed: true });
  if (receipt && await swapApplied(user.id, body.menu_id, receipt)) return applied();
  try {
    return await performSwap(user.id, body, receipt);
  } catch (e) {
    // Recover after a lost RPC reply or when a duplicate consumed the last swap.
    // Only a matching durable receipt can turn an error into success.
    if (receipt && await swapApplied(user.id, body.menu_id, receipt)) return applied();
    throw e;
  }
});

// Older deployments only accept POST. A retry must never reach their legacy writer.
export const PUT = POST;

async function performSwap(userId: string, body: z.infer<typeof Body>, receipt?: Receipt) {
  const prefs = await loadPreferences(userId);
  if (prefs) requireLabelService(prefs);

  const [subRes, perMenuRes, todayRes] = await Promise.all([
    db().rpc("has_active_subscription", { uid: userId }),
    db().from("menu_swaps").select("id", { count: "exact", head: true }).eq("menu_id", body.menu_id).eq("user_id", userId),
    db().from("menu_swaps").select("id", { count: "exact", head: true }).eq("user_id", userId)
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString()),
  ]);
  if (perMenuRes.error || todayRes.error || !Number.isInteger(perMenuRes.count) || !Number.isInteger(todayRes.count)) {
    throw new HttpError(503, "swap_unavailable", "Could not verify remaining swaps.");
  }
  const premium = must(subRes, "subscription check") === true;
  const limit = premium ? SWAPS_PER_MENU.premium : SWAPS_PER_MENU.free;
  if ((perMenuRes.count ?? 0) >= limit) {
    throw new HttpError(premium ? 429 : 402, premium ? "swap_limit" : "subscription_required",
      `This menu has used its ${limit} swaps${premium ? "" : "; subscribe for more"}`);
  }
  if ((todayRes.count ?? 0) >= SWAPS_PER_DAY) throw new HttpError(429, "rate_limited", "Daily swap limit reached");

  try {
    const result = await swapMeal({
      userId, receipt, expectedRecipeId: body.expected_recipe_id, menuId: body.menu_id, day: body.day, mealIndex: body.meal_index, reason: body.reason, today: sofiaToday(),
      ...(body.source === "book" ? { draftId: body.draft_id } : {}),
    });
    return json({
      menu_id: body.menu_id,
      recipe: result.recipe,
      extra_cost_eur: result.extraCostEur,
      total_cost_eur: result.totalCostEur,
      swaps_left: result.swapsLeft ?? (limit - (perMenuRes.count ?? 0) - 1),
    });
  } catch (err) {
    if (err instanceof PlanningError) throw new HttpError(422, "swap_failed", err.message, err.details);
    throw err;
  }
}

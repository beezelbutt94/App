/**
 * POST /api/plan/generate  { "start_date"?: "YYYY-MM-DD" }
 *
 * Fast checks run synchronously (auth, entitlement, budget feasibility) so the app gets an
 * immediate, actionable answer. The AI chain then runs in the background (waitUntil) and the
 * app polls `menus` (status generating -> ready | failed) through Supabase.
 */
import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { loadPreferences } from "../../src/planner/data.js";
import { checkFeasibility, generatePlan, loadInputs, PlanningError, savePlan } from "../../src/planner/generate.js";
import { householdPortions } from "../../src/domain/household.js";
import { db, must, requireUser } from "../../src/supabase.js";
import { householdOwnerOf } from "../../src/householdAccess.js";
import { aiUnavailable } from "../../src/ai/client.js";
import { reportError } from "../../src/observability.js";
import { generationQuotaExceeded, DAILY_GENERATION_LIMIT } from "../../src/planner/quota.js";
import { runBoardPlan } from "../../src/board/controller.js";
import { sofiaRewardMonth } from "../../src/planner/shareReward.js";

export const config = { maxDuration: 300 };

const FREE_PLAN_DAYS = 3;

const Body = z.object({ start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

function sofiaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJson(request, Body);
  if (await householdOwnerOf(user.id)) {
    throw new HttpError(409, "household_member", "Your household's planner makes the menu; leave the household to plan your own");
  }
  const prefs = await loadPreferences(user.id);
  if (!prefs) throw new HttpError(409, "onboarding_incomplete", "Complete onboarding first");

  const [subRes, profileRes, inflightRes, todayRes, adminRes] = await Promise.all([
    db().rpc("has_active_subscription", { uid: user.id }),
    db().from("profiles").select("free_plans_used").eq("id", user.id).single(),
    db().from("menus").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "generating")
      .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString()),
    db().from("menus").select("id", { count: "exact", head: true }).eq("user_id", user.id)
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString()),
    db().from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const premium = must(subRes, "subscription check") === true;
  const isAppAdmin = must(adminRes, "app admin grant") !== null;
  const freeUsed = (must(profileRes, "profile") as { free_plans_used: number }).free_plans_used;
  must(inflightRes, "in-flight generation check");
  must(todayRes, "daily generation check");
  if ((inflightRes.count ?? 0) > 0) throw new HttpError(409, "already_generating", "A plan is already being generated");
  if (!premium) {
    // The function cannot run longer than five minutes. Release reservations from terminated invocations.
    must(await db().from("menus").update({ status: "failed", error: '{"code":"internal","message":"Generation timed out"}' })
      .eq("user_id", user.id).eq("status", "generating")
      .or("first_free_generation.eq.true,share_reward_month.not.is.null")
      .lt("created_at", new Date(Date.now() - 10 * 60_000).toISOString()), "release expired free generation");
  }
  let rewardMonth: string | null = null;
  if (!premium && freeUsed >= 1) {
    const month = sofiaRewardMonth();
    const claim = must(await db().from("monthly_share_claims").select("reward_month")
      .eq("user_id", user.id).eq("reward_month", month).maybeSingle(), "monthly share claim");
    if (!claim) throw new HttpError(402, "share_reward_available", "Share KoShiYam to unlock one more menu this month.");
    const usage = await db().from("menus").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).eq("share_reward_month", month).neq("status", "failed");
    must(usage, "monthly reward usage");
    if (usage.count) throw new HttpError(402, "subscription_required", "Your monthly share reward has already been used.");
    rewardMonth = month;
  }
  if (generationQuotaExceeded(todayRes.count ?? 0, isAppAdmin)) {
    throw new HttpError(429, "rate_limited", `Daily plan limit of ${DAILY_GENERATION_LIMIT} reached, try again tomorrow`);
  }
  if (!premium) prefs.days = Math.min(prefs.days, FREE_PLAN_DAYS);

  const startDate = body.start_date ?? sofiaToday();
  let inputs;
  try {
    inputs = await loadInputs(prefs, startDate, user.id);
    checkFeasibility(inputs);
  } catch (err) {
    if (err instanceof PlanningError) {
      const status = err.code === "budget_too_low" ? 422 : 409;
      throw new HttpError(status, err.code, err.message, err.details);
    }
    throw err;
  }

  const created = await db().from("menus").insert({
      user_id: user.id,
      status: "generating",
      start_date: startDate,
      days: prefs.days,
      budget_eur: prefs.budgetEur,
      store_ids: prefs.storeIds,
      household_portions: householdPortions(prefs),
      locale: prefs.locale,
      ...(rewardMonth ? { share_reward_month: rewardMonth } : {}),
      ...(!premium && !rewardMonth ? { first_free_generation: true } : {}),
    }).select("id").single();
  if (rewardMonth && created.error?.code === "23505") {
    throw new HttpError(402, "subscription_required", "Your monthly share reward has already been used.");
  }
  if (!premium && created.error?.code === "23505") {
    throw new HttpError(409, "already_generating", "Refresh to check your first free menu.");
  }
  const menu = must(created, "create menu") as { id: string };

  // Two requests fired at the same moment both pass the in-flight check above. Only the oldest generating menu
  // proceeds; the others are removed, so parallel calls cannot buy extra free plans or extra AI spend.
  const racing = must(
    await db().from("menus").select("id").eq("user_id", user.id).eq("status", "generating")
      .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
      .order("created_at", { ascending: true }).order("id", { ascending: true }).limit(1),
    "check concurrent generation",
  ) as { id: string }[];
  if (racing[0] && racing[0].id !== menu.id) {
    await db().from("menus").delete().eq("id", menu.id);
    throw new HttpError(409, "already_generating", "A plan is already being generated");
  }

  waitUntil(runGeneration(menu.id, user.id, inputs));
  return json({ menu_id: menu.id, status: "generating", days: prefs.days, free_plan: !premium }, 202);
});

async function runGeneration(menuId: string, userId: string, inputs: Awaited<ReturnType<typeof loadInputs>>) {
  try {
    const allergens = must(await db().from("allergens").select("code, name_en, name_bg"), "allergens") as
      { code: string; name_en: string; name_bg: string }[];
    const names = new Map(allergens.map((a) => [a.code, inputs.prefs.locale === "bg" ? a.name_bg : a.name_en]));
    const result = await runBoardPlan(inputs, names, { userId, menuId });
    await savePlan(menuId, userId, inputs, result);
  } catch (err) {
    const planning = err instanceof PlanningError ? err : null;
    if (!planning) await reportError(err, { route: "plan/generate:background", userId, extra: { menuId } });
    const code = planning?.code ?? (aiUnavailable(err) ? "ai_unavailable" : "internal");
    const { error } = await db().from("menus").update({
      status: "failed",
      error: JSON.stringify({ code, message: planning?.message ?? "Generation failed", details: planning?.details ?? null }),
    }).eq("id", menuId);
    // The app polls this row: if it cannot be marked failed, it stays "generating" until the 10-minute guard.
    if (error) await reportError(error, { route: "plan/generate:mark-failed", userId, extra: { menuId } });
    return;
  }
}

/**
 * POST /api/plan/generate  { "start_date"?: "YYYY-MM-DD" }
 *
 * Recipes only: a menu is made from what the household told us (who eats, how long, diet, allergies, exclusions,
 * favourite foods, goal and style). There are no prices, shops or budgets anywhere in it.
 *
 * Fast checks run synchronously (auth, daily quota, enough usable ingredients) so the app gets an
 * immediate, actionable answer. The planner then runs in the background (waitUntil) and the
 * app polls `menus` (status generating -> ready | failed) through Supabase.
 */
import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { loadPreferences } from "../../src/planner/data.js";
import { generatePlan, loadInputs, PlanningError, savePlan, usableIngredients, type PlanInputs } from "../../src/planner/generate.js";
import { menuPortions } from "../../src/domain/household.js";
import { db, must, requireUser } from "../../src/supabase.js";
import { householdOwnerOf } from "../../src/householdAccess.js";
import { aiUnavailable, withAiDeadline } from "../../src/ai/client.js";
import { reportError } from "../../src/observability.js";
import { generationQuotaExceeded, DAILY_GENERATION_LIMIT } from "../../src/planner/quota.js";
import { requireAllergyService } from "../../src/planner/allergyHold.js";

export const config = { maxDuration: 300 };
/** AI work stops this long before the platform stops the function, leaving time to save the menu or its failure. */
const SAVE_MARGIN_MS = 60_000;
/** A run cannot outlive the function, so a menu still "generating" after this long was stopped mid-run. */
const STALE_GENERATING_MS = 10 * 60_000;


/** A day that exists, written YYYY-MM-DD: "2026-02-30" is refused here and not left to fail when the menu is saved. */
const calendarDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((day) => {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}, "Not a calendar date");
const Body = z.object({ start_date: calendarDay.optional() });

function sofiaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
}

export const POST = handle(async (request) => {
  const started = Date.now();
  const user = await requireUser(request);
  const body = await readJson(request, Body);
  if (await householdOwnerOf(user.id)) {
    throw new HttpError(409, "household_member", "Your household's planner makes the menu; leave the household to plan your own");
  }
  const prefs = await loadPreferences(user.id);
  if (!prefs) throw new HttpError(409, "onboarding_incomplete", "Complete onboarding first");

  // Before any database write: a refusal for a household with an allergy uses no menu and no quota.
  requireAllergyService(prefs);

  // A run the platform stopped (crash, out of memory) left its menu "generating": record it as failed, so the apps
  // stop waiting for it and the household can plan again.
  const { error: staleError } = await db().from("menus").update({
    status: "failed",
    error: JSON.stringify({ code: "internal", message: "Generation did not finish", details: null }),
  }).eq("user_id", user.id).eq("status", "generating").lt("created_at", new Date(started - STALE_GENERATING_MS).toISOString());
  if (staleError) await reportError(staleError, { route: "plan/generate:stale", userId: user.id });

  const [inflightRes, todayRes, adminRes] = await Promise.all([
    db().from("menus").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "generating")
      .gte("created_at", new Date(started - STALE_GENERATING_MS).toISOString()),
    db().from("menus").select("id", { count: "exact", head: true }).eq("user_id", user.id)
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString()),
    db().from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const isAppAdmin = must(adminRes, "app admin grant") !== null;
  // A count that could not be read is a failed check, never "none": one plan at a time and the daily limit fail closed.
  if (inflightRes.error || todayRes.error) {
    throw new Error(`generation limits check: ${(inflightRes.error ?? todayRes.error)!.message}`);
  }
  if ((inflightRes.count ?? 0) > 0) throw new HttpError(409, "already_generating", "A plan is already being generated");
  if (generationQuotaExceeded(todayRes.count ?? 0, isAppAdmin)) {
    throw new HttpError(429, "rate_limited", `Daily plan limit of ${DAILY_GENERATION_LIMIT} reached, try again tomorrow`);
  }

  const startDate = body.start_date ?? sofiaToday();
  const inputs = await loadInputs(prefs, startDate, user.id);
  try {
    // A diet and exclusions that leave almost nothing to cook from are answered now, before a menu row is counted.
    usableIngredients(inputs);
  } catch (err) {
    if (err instanceof PlanningError) throw new HttpError(409, err.code, err.message, err.details);
    throw err;
  }

  const menu = must(
    await db().from("menus").insert({
      user_id: user.id,
      status: "generating",
      start_date: startDate,
      days: prefs.days,
      // menus.budget_eur is a required column from the time menus had a budget; no menu has one any more.
      budget_eur: 0,
      household_portions: menuPortions(prefs),
      locale: prefs.locale,
    }).select("id").single(),
    "create menu",
  ) as { id: string };

  // Two requests fired at the same moment both pass the in-flight check above. Only the oldest generating menu
  // proceeds; the others are removed, so parallel calls cannot buy extra AI spend.
  const racing = must(
    await db().from("menus").select("id").eq("user_id", user.id).eq("status", "generating")
      .gte("created_at", new Date(started - STALE_GENERATING_MS).toISOString())
      .order("created_at", { ascending: true }).order("id", { ascending: true }).limit(1),
    "check concurrent generation",
  ) as { id: string }[];
  if (racing[0] && racing[0].id !== menu.id) {
    await db().from("menus").delete().eq("id", menu.id);
    throw new HttpError(409, "already_generating", "A plan is already being generated");
  }

  waitUntil(runGeneration(menu.id, user.id, inputs, started + config.maxDuration * 1000 - SAVE_MARGIN_MS));
  return json({ menu_id: menu.id, status: "generating", days: prefs.days, free_plan: false }, 202);
});

async function runGeneration(menuId: string, userId: string, inputs: PlanInputs, deadline: number) {
  try {
    const allergens = must(await db().from("allergens").select("code, name_en, name_bg"), "allergens") as
      { code: string; name_en: string; name_bg: string }[];
    const names = new Map(allergens.map((a) => [a.code, inputs.prefs.locale === "bg" ? a.name_bg : a.name_en]));
    const result = await withAiDeadline(deadline, () => generatePlan(inputs, names, { userId, menuId }));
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

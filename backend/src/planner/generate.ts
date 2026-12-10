import { randomUUID } from "node:crypto";
import { draftMenu, mealTypesFor, reviewNutrition } from "../ai/agents.js";
import { AiError } from "../ai/client.js";
import { assessBudget, type Feasibility } from "../domain/feasibility.js";
import {
  addDays, freezeNotes, bestUnitPrices, buildGroceryList, consolidateStores, frontLoadPerishables, upgradeQuality, type GroceryResult,
} from "../domain/grocery.js";
import { adultCalorieTarget, householdPortions } from "../domain/household.js";
import { auditSavedGroceryCoverage } from "../domain/groceryCoverageAudit.js";
import { macrosPerPortion } from "../domain/nutrition.js";
import { eggQuantityProblems, menuVarietyProblems, hasCompleteNutrition, nutritionFeedback, planningAdvice, recalculatePlanCalories } from "../domain/planningQuality.js";
import { atHome, withPantry } from "../domain/pantry.js";
import { excessiveProduceProblems } from "../domain/produceQuantity.js";
import { dietsAllowing, effectiveAllergies, validatePlanSafety } from "../domain/safety.js";
import { withoutAllergenProducts } from "../domain/productChecks.js";
import { recentPublicHoliday } from "../domain/season.js";
import { loyaltyColumn, weighedColumns, type Ingredient, type PlanDraft, type Preferences, type Recipe } from "../domain/types.js";
import { env } from "../env.js";
import { planFromLibrary } from "../library/planner.js";
import { littleMenuProblems, littleMenus } from "../library/littlePlanner.js";
import { db, must } from "../supabase.js";
import { loadIngredients, loadOffers, loadStores, loadSwapLessons, withEstimates, type StoreInfo } from "./data.js";
import type { FinanceAudit } from "../board/controller.js";
import { expertAdvice } from "../board/experts.js";

import { assertReviewedBasket, labelHold, reviewedInventory } from "./labelInventory.js";
import { needsPackLabels } from "../domain/retailLabels.js";

export const MAX_ATTEMPTS = 3;

export class PlanningError extends Error {
  constructor(
    public readonly code: "no_stores" | "no_prices" | "budget_too_low" | "unsafe" | "over_budget" | "ai_failed",
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface PlanInputs {
  prefs: Preferences;
  startDate: string;
  stores: StoreInfo[];
  ingredients: Map<string, Ingredient>;
  offers: Awaited<ReturnType<typeof loadOffers>>;
  swapLessons?: string[]; // what the household rejected in earlier menus
}

export async function loadInputs(prefs: Preferences, startDate: string, userId?: string): Promise<PlanInputs> {
  const stores = await loadStores(prefs.storeIds);
  if (!stores.length) throw new PlanningError("no_stores", "Choose at least one store first");
  const [ingredients, offers, swapLessons] = await Promise.all([
    loadIngredients(),
    loadOffers(stores, startDate),
    userId ? loadSwapLessons(userId) : Promise.resolve([]),
  ]);
  // A product is filed under one ingredient, but its name can say more ("хляб с орехи"): never send an allergic
  // household to buy it. Ingredients left without a product get an estimated price like any other; a household with
  // allergies then keeps only the packs whose label was reviewed (reviewedInventory).
  const safeOffers = withoutAllergenProducts(offers, ingredients, effectiveAllergies(prefs));
  return reviewedInventory({ prefs, startDate, stores, ingredients, offers: withEstimates(safeOffers, ingredients, stores), swapLessons });
}

/** The ingredients this household may use at all, decided by code (not by the AI). */
export function allowedIngredients(inputs: PlanInputs, prices: ReturnType<typeof bestUnitPrices>): Ingredient[] {
  const strict = { ...inputs.prefs, allergies: effectiveAllergies(inputs.prefs) };
  // In a mixed-diet household an ingredient only one group may eat is still allowed, for that group's add-ons.
  return [...inputs.ingredients.values()].filter((i) => prices.has(i.id) && dietsAllowing(i, strict).length > 0);
}

export function checkFeasibility(inputs: PlanInputs): { feasibility: Feasibility; prices: ReturnType<typeof bestUnitPrices>; allowed: Ingredient[] } {
  const prices = bestUnitPrices(inputs.offers.byIngredient, inputs.prefs.avoidLowQuality);
  // Pantry staples are free for the Chef and allowed even when no chosen store sells them.
  const chefPrices = withPantry(prices, atHome(inputs.prefs, inputs.ingredients));
  const allowed = allowedIngredients(inputs, chefPrices);
  if (allowed.length < 8) {
    if (needsPackLabels(inputs.prefs)) throw labelHold(inputs.prefs);
    throw new PlanningError("no_prices", "Not enough priced ingredients for these stores and restrictions yet", {
      allowed: allowed.length,
    });
  }
  const allowedPrices = new Map([...prices].filter(([id]) => allowed.some((a) => a.id === id)));
  const feasibility = assessBudget(inputs.prefs, inputs.ingredients, allowedPrices);
  if (!feasibility.feasible) {
    throw new PlanningError("budget_too_low", "The budget is too low for this many days", {
      minimum_budget_eur: feasibility.estimatedMinimumEur,
      max_days_for_budget: feasibility.maxDaysForBudget,
      requested_days: inputs.prefs.days,
      budget_eur: inputs.prefs.budgetEur,
    });
  }
  return { feasibility, prices: chefPrices, allowed };
}

/** Structural checks the schema cannot express: day count and meal slots. */
function structureFeedback(plan: PlanDraft, prefs: Preferences): string[] {
  const feedback: string[] = [];
  if (new Set(plan.recipes.map((r) => r.id)).size !== plan.recipes.length) feedback.push("Recipe ids must be unique.");
  const expected = mealTypesFor(prefs.mealsPerDay);
  const days = new Set(plan.days.map((d) => d.day));
  for (let d = 0; d < prefs.days; d++) if (!days.has(d)) feedback.push(`Day ${d} is missing.`);
  if (plan.days.length !== prefs.days) feedback.push(`Return exactly ${prefs.days} days, not ${plan.days.length}.`);
  for (const day of plan.days) {
    if (!Number.isInteger(day.day) || day.day < 0 || day.day >= prefs.days) feedback.push(`Invalid day index ${day.day}.`);
    if (day.meals.length !== expected.length) feedback.push(`Day ${day.day} must have ${expected.length} meals (${expected.join(", ")}).`);
    else if (day.meals.some((m, index) => m.mealType !== expected[index]))
      feedback.push(`Day ${day.day} must use the ordered meal types ${expected.join(", ")}.`);
  }
  return feedback;
}

export interface PlanResult {
  financeAudit?: FinanceAudit;
  plan: PlanDraft;
  grocery: GroceryResult;
  attempts: number;
  guidance: string[];
  feasibility: Feasibility;
  /** Who wrote the menu: the recipe library (code only) or the AI agents. */
  source?: "library" | "ai";
}

/**
 * Generate a plan. First from the recipe library (code only, see library/planner.ts); when the library cannot cover
 * this household (PLANNER=auto), the AI path: Nutrition & Safety agent -> Chef agent -> deterministic validation,
 * retried with precise feedback. Only a plan that passes EVERY check is returned.
 */
export async function generatePlan(
  inputs: PlanInputs,
  allergenNames: Map<string, string>,
  owner: { userId?: string; menuId?: string } = {},
): Promise<PlanResult> {
  inputs = reviewedInventory(inputs);
  const { prefs } = inputs;
  const { feasibility, prices, allowed: codeAllowed } = checkFeasibility(inputs);

  const mode = needsPackLabels(prefs) ? "library" : env().PLANNER;
  if (mode !== "ai") {
    const library = planFromLibrary({ prefs, startDate: inputs.startDate, ingredients: inputs.ingredients,
      offersByIngredient: inputs.offers.byIngredient, prices, allowedIds: new Set(codeAllowed.map((i) => i.id)) },
      owner.menuId ?? randomUUID());
    if (library.ok) {
      const problems = [...structureFeedback(library.plan, prefs), ...excessiveProduceProblems(library.plan, householdPortions(prefs)), ...(prefs.children > 0 && prefs.budgetEur >= 200 && prefs.budgetEur / (prefs.days * householdPortions(prefs)) >= 7 ? menuVarietyProblems(library.plan) : [])];
      if (problems.length) throw new PlanningError("ai_failed", "Generated menu has an incomplete timeframe", { problems });
      return { plan: library.plan, grocery: finalList(library.plan, inputs), attempts: 1, guidance: [], feasibility, source: "library" };
    }
    if (mode === "library") {
      const code = library.reason === "over_budget" ? "over_budget" : library.reason === "unsafe" ? "unsafe" : "no_prices";
      throw new PlanningError(code, "The recipe library has no menu for these settings",
        { problems: library.problems, ...(library.totalEur !== undefined ? { total_eur: library.totalEur } : {}) });
    }
  }

  // The logistics and finance advice is optional context for the Chef: a refused, invalid or late answer is skipped.
  const advise = (role: "logistics" | "financist", facts: Record<string, unknown>) => expertAdvice(role, facts, owner)
    .catch((err: unknown) => {
      if (!(err instanceof AiError) || err.reason === "unavailable") throw err;
      console.warn(`${role} advice skipped: ${err.reason}`);
      return [] as string[];
    });
  const logistics = await advise("logistics", {locale: prefs.locale, days: prefs.days,
    selected_store_count: inputs.stores.length, shopping_interval_days: 7,
    confirmed_pantry_ingredient_ids: prefs.pantry ?? [], pantry_quantities: "unknown",
    short_life_window_hours: 48});
  const review = await reviewNutrition(prefs, codeAllowed, allergenNames, owner);
  const economics = await advise("financist", {locale: prefs.locale, budget_eur: prefs.budgetEur,
    minimum_estimate_eur: feasibility.estimatedMinimumEur, reserve_fraction: 0.1,
    basket_status: "pending Chef quantities; final SQL audit is mandatory",
    currency: "EUR", reference_bgn_rate: 1.95583});
  review.guidance.push(...logistics, ...economics);
  const aiExcluded = new Set(review.exclude.map((e) => e.ingredientId));
  const allowed = codeAllowed.filter((i) => !aiExcluded.has(i.id));
  const allowedIds = new Set(allowed.map((i) => i.id));
  const portions = householdPortions(prefs);
  const dailyKcal = adultCalorieTarget(prefs);

  let feedback: string[] = [];
  let lastProblem: PlanningError | null = null;
  const finish = (plan: PlanDraft, attempts: number): PlanResult => {
    const grocery = finalList(plan, inputs);
    plan.notes.push(...planningAdvice(prefs, grocery.lines.some((line) => line.priceSource === "baseline")));
    if (!hasCompleteNutrition(plan, inputs.ingredients)) plan.notes.push(prefs.locale === "bg"
      ? "Липсват хранителни данни за част от съставките; калориите и макросите не са напълно потвърдени."
      : "Some ingredient nutrition data is missing; calories and macros are not fully verified.");
    return { plan, grocery, attempts, guidance: review.guidance, feasibility, source: "ai" };
  };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let draft: PlanDraft;
    try {
      draft = await draftMenu({ prefs, portions, ingredients: allowed, prices, guidance: review.guidance,
        dailyKcalPerAdult: Math.round(dailyKcal), feedback, startDate: inputs.startDate, history: inputs.swapLessons, owner,
        offersByIngredient: inputs.offers.byIngredient });
    } catch (err) {
      if (err instanceof AiError) {
        if (err.reason === "timeout") throw new PlanningError("ai_failed", "Menu generation ran out of time");
        lastProblem = new PlanningError("ai_failed", `Menu generation failed: ${err.message}`);
        feedback = err.reason === "truncated" ? ["Your answer was too long. Reuse recipes and keep steps short."] : [];
        continue;
      }
      throw err;
    }

    // The babies' and toddlers' menu never comes from the model: it is the same code-built menu as on the library path.
    const little = littleMenus({ prefs, startDate: inputs.startDate, ingredients: inputs.ingredients,
      offersByIngredient: inputs.offers.byIngredient, prices }, owner.menuId ?? "");
    if (little.menus.length) draft.little = little.menus;
    draft.notes.push(...little.notes);
    const safety = [...validatePlanSafety(draft, inputs.ingredients, allowedIds, prefs),
      ...littleMenuProblems(draft.little, inputs.ingredients, prefs).map((detail) => ({ kind: "excluded" as const, recipeId: "little", detail }))];
    const structure = structureFeedback(draft, prefs);
    if (safety.length || structure.length) {
      lastProblem = safety.length
        ? new PlanningError("unsafe", "Generated menu failed the allergy/diet safety check", { violations: safety })
        : new PlanningError("ai_failed", "Generated menu had the wrong structure", { problems: structure });
      feedback = [
        ...safety.map((v) => `Recipe ${v.recipeId}: ${v.detail}. Remove it completely.`),
        ...structure,
      ];
      continue;
    }

    const plan = frontLoadPerishables(recalculatePlanCalories(draft, inputs.ingredients), inputs.ingredients);
    const grocery = buildGroceryList(plan, inputs.ingredients, inputs.offers.byIngredient, portions, inputs.startDate,
      prefs.avoidLowQuality, atHome(prefs, inputs.ingredients));
    const problems: string[] = [...nutritionFeedback(plan, prefs, inputs.ingredients), ...eggQuantityProblems(plan, portions), ...excessiveProduceProblems(plan, portions), ...(prefs.children > 0 && prefs.budgetEur >= 200 && prefs.budgetEur / (prefs.days * portions) >= 7 ? menuVarietyProblems(plan) : [])];
    if (grocery.missing.length) problems.push(`These ingredients cannot be bought in the chosen stores: ${grocery.missing.join(", ")}.`);
    for (const l of grocery.late) {
      problems.push(`${l.ingredientId} is used on day ${l.day} but spoils by ${l.cookBy}; use it earlier in the week or drop it.`);
    }
    if (grocery.total > prefs.budgetEur) {
      const top = [...grocery.lines].sort((a, b) => b.cost - a.cost).slice(0, 5)
        .map((l) => `${l.ingredientId} ${l.cost.toFixed(2)} EUR`).join(", ");
      problems.push(`The menu costs ${grocery.total.toFixed(2)} EUR, ${(grocery.total - prefs.budgetEur).toFixed(2)} EUR over the ` +
        `${prefs.budgetEur.toFixed(2)} EUR budget. Biggest costs: ${top}. Use cheaper staples and smaller portions of these.`);
    }
    if (!problems.length) return finish(plan, attempt);
    lastProblem = new PlanningError(grocery.total > prefs.budgetEur ? "over_budget" : "ai_failed",
      "Generated menu did not fit the budget or freshness rules", { problems, total_eur: grocery.total });
    feedback = problems;
  }
  throw lastProblem ?? new PlanningError("ai_failed", "Menu generation failed");
}

/**
 * The shopping list as it is saved: in as few shops as make sense (consolidateStores), then better products where
 * the budget allows (upgradeQuality), only from the shops still on the list.
 */
export function finalList(plan: PlanDraft, inputs: Pick<PlanInputs, "prefs" | "startDate" | "ingredients" | "offers">): GroceryResult {
  inputs = reviewedInventory(inputs);
  const { prefs } = inputs;
  const { grocery, offers } = consolidateStores(plan, inputs.ingredients, inputs.offers.byIngredient, householdPortions(prefs),
    inputs.startDate, prefs.avoidLowQuality, atHome(prefs, inputs.ingredients), prefs.budgetEur);
  // Optional product upgrades must not spend the household's entire price-change reserve, and a household that
  // asked for a lower bill keeps the cheapest list.
  const result = prefs.avoidLowQuality && prefs.menuGoal !== "save_money" ? upgradeQuality(grocery, offers, prefs.budgetEur, 0.1) : grocery;
  assertReviewedBasket(inputs, plan, result);
  return result;
}

/** A recipe in the shape stored in menus.plan (also used by the swap engine). */
export function storedRecipe(r: Recipe, name: (ingredientId: string) => string, portions: number,
  ingredients: Map<string, Ingredient>) {
  return {
    id: r.id,
    name: r.name,
    meal_type: r.mealType,
    prep_minutes: r.prepMinutes,
    kcal_per_portion: r.kcalPerPortion,
    macros_per_portion: macrosPerPortion(r, ingredients),
    difficulty: r.difficulty,
    cuisine: r.cuisine,
    steps: r.steps,
    ...(r.culinarySourceId ? { culinary_source_id: r.culinarySourceId } : {}),
    ingredients: r.ingredients.map((x) => ({
      ingredient_id: x.ingredientId,
      name: name(x.ingredientId),
      quantity_household: Math.round(x.quantityPerPortion * portions * 10) / 10,
      quantity_per_portion: x.quantityPerPortion,
      unit: x.unit,
    })),
    add_ons: (r.addOns ?? []).map((a) => ({
      diet: a.diet,
      portions: a.portions,
      note: a.note,
      ingredients: a.ingredients.map((x) => ({
        ingredient_id: x.ingredientId,
        name: name(x.ingredientId),
        quantity_household: Math.round(x.quantityPerPortion * a.portions * 10) / 10,
        quantity_per_portion: x.quantityPerPortion,
        unit: x.unit,
      })),
    })),
  };
}

/** What the menu tells the user about its prices: chosen stores that have none, so nothing is bought there. */
export function priceNotes(inputs: Pick<PlanInputs, "prefs" | "offers">, estimatedOnList: string[] = []): string[] {
  const bg = inputs.prefs.locale === "bg";
  const notes: string[] = [];
  const missing = inputs.offers.storesWithoutPrices ?? [];
  if (missing.length) {
    notes.push(bg
      ? `Няма цени за: ${missing.join(", ")}. Списъкът за пазаруване е само от другите избрани магазини.`
      : `No prices for: ${missing.join(", ")}. The shopping list uses only your other chosen stores.`);
  }
  const estimatedNames = [...new Set(estimatedOnList)];
  if (estimatedNames.length) {
    notes.push(bg
      ? `Продукти с ориентировъчни цени (${estimatedNames.length}): ${estimatedNames.join(", ")}. Цените са приблизителни оценки по базови или референтни стойности, не са потвърдени оферти от магазина.`
      : `Items with estimated prices (${estimatedNames.length}): ${estimatedNames.join(", ")}. Prices are approximate baseline or reference estimates, not confirmed store offers.`);
  }
  return notes;
}

/** Product formulations can change after the recorded review. */
export function allergyNotes(prefs: Preferences): string[] {
  if (!effectiveAllergies(prefs).length) return [];
  return [prefs.locale === "bg"
    ? "Преди покупка сверете точната опаковка и предупрежденията „може да съдържа следи“. При променен етикет не използвайте продукта."
    : "Before buying, check the exact pack and any ‘may contain traces’ statement. Do not use a product whose declaration has changed."];
}

/** Persist a finished plan: the menu row (plan + transparent cost breakdown) and its grocery list. */
export async function savePlan(menuId: string, userId: string, inputs: PlanInputs, result: PlanResult): Promise<void> {
  inputs = reviewedInventory(inputs);
  const { prefs, startDate, stores, ingredients } = inputs;
  const { plan, grocery } = result;
  assertReviewedBasket(inputs, plan, grocery);
  const portions = householdPortions(prefs);
  const problems = [...structureFeedback(plan, prefs), ...eggQuantityProblems(plan, portions),
    ...littleMenuProblems(plan.little, ingredients, prefs),
    ...auditSavedGroceryCoverage(plan, ingredients, portions, grocery, atHome(prefs, ingredients))];
  if (problems.length) throw new PlanningError("ai_failed", "Cannot save an incomplete menu", { problems });
  const name = (id: string) => {
    const i = ingredients.get(id);
    return i ? (prefs.locale === "bg" ? i.nameBg : i.nameEn) : id;
  };
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  const perStore = new Map<string, number>();
  for (const l of grocery.lines) {
    const key = l.offer.storeId ?? l.offer.chain;
    perStore.set(key, (perStore.get(key) ?? 0) + l.cost);
  }
  const estimatedLines = grocery.lines.filter((l) => l.offer.source === "baseline");
  const costBreakdown = {
    numeric_audit: result.financeAudit ?? null,
    ...(needsPackLabels(prefs) ? { reviewed_pack_allergies: effectiveAllergies(prefs).sort() } : {}),
    budget_eur: prefs.budgetEur,
    total_eur: grocery.total,
    regular_total_eur: grocery.regularTotal,
    savings_eur: grocery.savings,
    remaining_budget_eur: Math.round((prefs.budgetEur - grocery.total) * 100) / 100,
    household_portions: portions,
    per_store: [...perStore].map(([id, total]) => ({ store_id: id, name: storeName.get(id) ?? id, total_eur: Math.round(total * 100) / 100 })),
    estimated_price_chains: inputs.offers.staleChains,
    has_estimated_prices: estimatedLines.length > 0,
    estimated_price_line_count: estimatedLines.length,
    // Why some prices are estimates: right after a public holiday shops publish nothing, which is expected.
    estimate_reason: !inputs.offers.staleChains.length ? null : recentPublicHoliday(inputs.startDate) ? "holiday" : "stale_data",
    lines: grocery.lines.map((l) => ({
      ingredient_id: l.ingredientId,
      price_source: l.offer.source,
      product_id: l.offer.productId,
      name: name(l.ingredientId),
      product: l.offer.name,
      packs: l.packs,
      pack_size: l.offer.packSize,
      unit_price_eur: l.unitPrice,
      regular_price_eur: l.offer.price,
      cost_eur: l.cost,
      saved_eur: Math.round((l.regularCost - l.cost) * 100) / 100,
      sold_by_weight: Boolean(l.offer.soldByWeight),
      formula: l.offer.soldByWeight
        ? `${l.offer.packSize} × ${(l.unitPrice / l.offer.packSize).toFixed(2)} €/kg = ${l.cost.toFixed(2)} €`
        : `${l.packs} × ${l.unitPrice.toFixed(2)} € = ${l.cost.toFixed(2)} €`,
    })),
  };
  const recipes = plan.recipes.map((r) => storedRecipe(r, name, portions, ingredients));
  const cookFirst = (date: string) =>
    grocery.lines.filter((l) => l.risk === "high" && l.cookBy === date).map((l) => name(l.ingredientId));
  const days = plan.days
    .sort((a, b) => a.day - b.day)
    .map((d) => {
      const date = addDays(startDate, d.day);
      return { day: d.day, date, meals: d.meals.map((m) => ({ meal_type: m.mealType, recipe_id: m.recipeId })), cook_first: cookFirst(date) };
    });

  must(
    await db().from("grocery_items").insert(
      grocery.lines.map((l) => ({
        menu_id: menuId,
        user_id: userId,
        ingredient_id: l.ingredientId,
        product_id: l.offer.productId,
        store_id: l.offer.storeId,
        ...weighedColumns(l.offer, l.offer.source === "baseline" ? name(l.ingredientId) : l.offer.name, prefs.locale),
        trip: l.trip,
        shop_on: l.shopOn,
        packs: l.packs,
        pack_size: l.offer.packSize,
        quantity_needed: Math.round(l.quantityNeeded * 10000) / 10000,
        unit: ingredients.get(l.ingredientId)?.baseUnit ?? "kg",
        unit_price_eur: l.unitPrice,
        cost_eur: l.cost,
        regular_cost_eur: l.regularCost,
        is_promo: l.isPromo,
        ...loyaltyColumn(l.offer),
        risk: l.risk,
        cook_by: l.cookBy,
        category: ingredients.get(l.ingredientId)?.category ?? "other",
        price_source: l.priceSource,
      })),
    ),
    "save grocery items",
  );
  must(
    await db()
      .from("menus")
      .update({
        status: "ready",
        total_cost_eur: grocery.total,
        regular_cost_eur: grocery.regularTotal,
        savings_eur: grocery.savings,
        plan: { recipes, days, notes: [...plan.notes, ...freezeNotes(grocery, name, prefs.locale), ...priceNotes(inputs, estimatedLines.map((l) => name(l.ingredientId))),
        ...allergyNotes(prefs)], guidance: result.guidance, source: result.source ?? "ai",
        ...(plan.little?.length ? { little_ones: plan.little.map((m) => ({
          stage: m.stage, children: m.children, from_months: m.fromMonths, notes: m.notes,
          recipes: m.recipes.map((r) => storedRecipe(r, name, m.children, ingredients)),
          days: [...m.days].sort((a, b) => a.day - b.day).map((d) => ({ day: d.day, date: addDays(startDate, d.day),
            meals: d.meals.map((x) => ({ meal_type: x.mealType, recipe_id: x.recipeId })) })),
        })) } : {}),
        personalisation: { goal: prefs.menuGoal ?? "balanced", style: prefs.menuStyle ?? "balanced" } },
        cost_breakdown: costBreakdown,
        price_data_stale: inputs.offers.staleChains.length > 0,
        safety_check_passed: true,
        generation_attempts: result.attempts,
        error: null,
      })
      .eq("id", menuId),
    "save menu",
  );
}

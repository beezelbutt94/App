import { randomUUID } from "node:crypto";
import { draftMenu, mealTypesFor, reviewNutrition } from "../ai/agents.js";
import { AiError } from "../ai/client.js";
import { shortLifeIngredients } from "../board/guards.js";
import { addDays, buildIngredientList, freezeNotes, frontLoadPerishables, listLabel, type IngredientList, type ListLine } from "../domain/grocery.js";
import { adultCalorieTarget, menuPortions } from "../domain/household.js";
import { auditListCoverage } from "../domain/groceryCoverageAudit.js";
import { macrosPerPortion } from "../domain/nutrition.js";
import { eggQuantityProblems, menuVarietyProblems, hasCompleteNutrition, nutritionFeedback, planningAdvice, recalculatePlanCalories } from "../domain/planningQuality.js";
import { excessiveProduceProblems } from "../domain/produceQuantity.js";
import { dietsAllowing, effectiveAllergies, validatePlanSafety } from "../domain/safety.js";
import type { Ingredient, Locale, PlanDraft, Preferences, Recipe } from "../domain/types.js";
import { env } from "../env.js";
import { planFromLibrary } from "../library/planner.js";
import { littleMenuProblems, littleMenus } from "../library/littlePlanner.js";
import { db, must } from "../supabase.js";
import { hasAllergies, requireAllergyService } from "./allergyHold.js";
import { loadIngredients, loadSwapLessons } from "./data.js";

export const MAX_ATTEMPTS = 3;
/** With fewer ingredients than this left, no week of different dishes can be cooked. */
export const MIN_USABLE_INGREDIENTS = 8;

export class PlanningError extends Error {
  constructor(
    public readonly code: "no_recipes" | "unsafe" | "ai_failed",
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export interface PlanInputs {
  prefs: Preferences;
  startDate: string;
  ingredients: Map<string, Ingredient>;
  swapLessons?: string[]; // what the household rejected in earlier menus
}

/**
 * Everything a menu is made from: what the household told us and the ingredient catalogue. Fresh food that does not
 * keep is planned for the first two days after shopping (shortLifeIngredients), here and when a meal is swapped.
 */
export async function loadInputs(prefs: Preferences, startDate: string, userId?: string): Promise<PlanInputs> {
  const [ingredients, swapLessons] = await Promise.all([
    loadIngredients(),
    userId ? loadSwapLessons(userId) : Promise.resolve([]),
  ]);
  return { prefs, startDate, ingredients: shortLifeIngredients(ingredients), swapLessons };
}

/** The ingredients this household may use at all, decided by code (not by the AI). */
export function allowedIngredients(inputs: Pick<PlanInputs, "prefs" | "ingredients">): Ingredient[] {
  const strict = { ...inputs.prefs, allergies: effectiveAllergies(inputs.prefs) };
  // In a mixed-diet household an ingredient only one group may eat is still allowed, for that group's add-ons.
  return [...inputs.ingredients.values()].filter((i) => dietsAllowing(i, strict).length > 0);
}

/** The quick check before a menu is started: the household's diet and exclusions must leave enough to cook from. */
export function usableIngredients(inputs: Pick<PlanInputs, "prefs" | "ingredients">): Ingredient[] {
  const allowed = allowedIngredients(inputs);
  if (allowed.length < MIN_USABLE_INGREDIENTS) {
    throw new PlanningError("no_recipes", "Too few ingredients are left for these restrictions", { allowed: allowed.length });
  }
  return allowed;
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
  plan: PlanDraft;
  /** The ingredients of the plan's recipes with their amounts: the whole "shopping list". */
  list: IngredientList;
  attempts: number;
  guidance: string[];
  /** Who wrote the menu: the recipe library (code only) or the AI agents. */
  source?: "library" | "ai";
}

const shortLifeNote = (prefs: Pick<Preferences, "locale">) => prefs.locale === "bg"
  ? "Краткотрайните продукти са планирани за първите 48 часа след пазаруване. Проверете срока на опаковката."
  : "Short-life ingredients are scheduled within the first 48 hours after shopping. Check the package use-by date.";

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
  const { prefs } = inputs;
  requireAllergyService(prefs);
  const codeAllowed = usableIngredients(inputs);
  const portions = menuPortions(prefs);

  // A household with an allergy is only ever planned by code, from recipes whose every ingredient is declared.
  const mode = hasAllergies(prefs) ? "library" : env().PLANNER;
  if (mode !== "ai") {
    const library = planFromLibrary({ prefs, startDate: inputs.startDate, ingredients: inputs.ingredients,
      allowedIds: new Set(codeAllowed.map((i) => i.id)) }, owner.menuId ?? randomUUID());
    if (library.ok) {
      // The library planner tries other dishes where one vegetable runs over; this is the last gate before the menu
      // leaves the planner.
      const problems = [...structureFeedback(library.plan, prefs), ...excessiveProduceProblems(library.plan, portions)];
      if (problems.length) throw new PlanningError("ai_failed", "Generated menu has an incomplete timeframe", { problems });
      library.plan.notes.push(shortLifeNote(prefs));
      return { plan: library.plan, list: library.list, attempts: 1, guidance: [], source: "library" };
    }
    if (mode === "library") {
      throw new PlanningError(library.reason === "unsafe" ? "unsafe" : "no_recipes", "The recipe library has no menu for these settings",
        { problems: library.problems });
    }
  }

  const review = await reviewNutrition(prefs, codeAllowed, allergenNames, owner);
  const aiExcluded = new Set(review.exclude.map((e) => e.ingredientId));
  const allowed = codeAllowed.filter((i) => !aiExcluded.has(i.id));
  const allowedIds = new Set(allowed.map((i) => i.id));
  const dailyKcal = adultCalorieTarget(prefs);

  let feedback: string[] = [];
  let lastProblem: PlanningError | null = null;
  const finish = (plan: PlanDraft, list: IngredientList, attempts: number): PlanResult => {
    plan.notes.push(...planningAdvice(prefs));
    if (!hasCompleteNutrition(plan, inputs.ingredients)) plan.notes.push(prefs.locale === "bg"
      ? "Липсват хранителни данни за част от съставките; калориите и макросите не са напълно потвърдени."
      : "Some ingredient nutrition data is missing; calories and macros are not fully verified.");
    plan.notes.push(shortLifeNote(prefs));
    return { plan, list, attempts, guidance: review.guidance, source: "ai" };
  };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let draft: PlanDraft;
    try {
      draft = await draftMenu({ prefs, portions, ingredients: allowed, guidance: review.guidance,
        dailyKcalPerAdult: Math.round(dailyKcal), feedback, startDate: inputs.startDate, history: inputs.swapLessons, owner });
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
    const little = littleMenus({ prefs, startDate: inputs.startDate, ingredients: inputs.ingredients }, owner.menuId ?? "");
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
    const list = buildIngredientList(plan, inputs.ingredients, portions, inputs.startDate);
    const problems: string[] = [...nutritionFeedback(plan, prefs, inputs.ingredients), ...eggQuantityProblems(plan, portions),
      ...excessiveProduceProblems(plan, portions),
      // Variety is asked for while there is still an attempt left to deliver it; the last attempt is not failed for it.
      ...(attempt < MAX_ATTEMPTS ? menuVarietyProblems(plan) : [])];
    for (const l of list.late) {
      problems.push(`${l.ingredientId} is used on day ${l.day} but spoils by ${l.cookBy}; use it earlier in the week or drop it.`);
    }
    if (!problems.length) return finish(plan, list, attempt);
    lastProblem = new PlanningError("ai_failed", "Generated menu did not meet the nutrition, variety or freshness rules", { problems });
    feedback = problems;
  }
  throw lastProblem ?? new PlanningError("ai_failed", "Menu generation failed");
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

/**
 * A list line as a grocery_items row. The table still has the columns of the former priced shopping list, and the
 * published Android app reads them, so they are filled with neutral values: one "pack", no product, no shop and no
 * price. `sold_by_weight` makes that app print the label as it is ("Картофи · 650 г") instead of "1 × ...".
 */
export function listRow(line: ListLine, ingredient: Ingredient, locale: Locale) {
  return {
    ingredient_id: line.ingredientId,
    product_id: null,
    store_id: null,
    display_name: listLabel(ingredient, line.quantityNeeded, locale),
    sold_by_weight: true,
    trip: line.trip,
    shop_on: line.shopOn,
    packs: 1,
    pack_size: null,
    quantity_needed: line.quantityNeeded,
    unit: ingredient.baseUnit,
    unit_price_eur: 0,
    cost_eur: 0,
    regular_cost_eur: 0,
    is_promo: false,
    risk: line.risk,
    cook_by: line.cookBy,
    category: ingredient.category,
    price_source: "baseline" as const,
  };
}

/** A pack can differ from the ingredient it stands for: said on every menu of a household with an allergy. */
export function allergyNotes(prefs: Preferences): string[] {
  if (!effectiveAllergies(prefs).length) return [];
  return [prefs.locale === "bg"
    ? "Преди покупка сверете точната опаковка и предупрежденията „може да съдържа следи“. При променен етикет не използвайте продукта."
    : "Before buying, check the exact pack and any ‘may contain traces’ statement. Do not use a product whose declaration has changed."];
}

/** Persist a finished plan: the menu row (recipes, days and notes) and its ingredient list. */
export async function savePlan(menuId: string, userId: string, inputs: PlanInputs, result: PlanResult): Promise<void> {
  const { prefs, startDate, ingredients } = inputs;
  const { plan, list } = result;
  requireAllergyService(prefs);
  const portions = menuPortions(prefs);
  const problems = [...structureFeedback(plan, prefs), ...eggQuantityProblems(plan, portions),
    ...littleMenuProblems(plan.little, ingredients, prefs),
    ...auditListCoverage(plan, ingredients, portions, list)];
  if (problems.length) throw new PlanningError("ai_failed", "Cannot save an incomplete menu", { problems });
  const name = (id: string) => {
    const i = ingredients.get(id);
    return i ? (prefs.locale === "bg" ? i.nameBg : i.nameEn) : id;
  };
  const recipes = plan.recipes.map((r) => storedRecipe(r, name, portions, ingredients));
  const cookFirst = (date: string) =>
    list.lines.filter((l) => l.risk === "high" && l.cookBy === date).map((l) => name(l.ingredientId));
  const days = plan.days
    .sort((a, b) => a.day - b.day)
    .map((d) => {
      const date = addDays(startDate, d.day);
      return { day: d.day, date, meals: d.meals.map((m) => ({ meal_type: m.mealType, recipe_id: m.recipeId })), cook_first: cookFirst(date) };
    });

  must(
    await db().from("grocery_items").insert(
      list.lines.map((l) => ({ menu_id: menuId, user_id: userId, ...listRow(l, ingredients.get(l.ingredientId)!, prefs.locale) })),
    ),
    "save grocery items",
  );
  must(
    await db()
      .from("menus")
      .update({
        status: "ready",
        plan: { recipes, days, notes: [...plan.notes, ...freezeNotes(list, name, prefs.locale), ...allergyNotes(prefs)],
        guidance: result.guidance, source: result.source ?? "ai",
        ...(plan.little?.length ? { little_ones: plan.little.map((m) => ({
          stage: m.stage, children: m.children, from_months: m.fromMonths, notes: m.notes,
          recipes: m.recipes.map((r) => storedRecipe(r, name, m.children, ingredients)),
          days: [...m.days].sort((a, b) => a.day - b.day).map((d) => ({ day: d.day, date: addDays(startDate, d.day),
            meals: d.meals.map((x) => ({ meal_type: x.mealType, recipe_id: x.recipeId })) })),
        })) } : {}),
        personalisation: { goal: prefs.menuGoal ?? "balanced", style: prefs.menuStyle ?? "balanced" } },
        safety_check_passed: true,
        generation_attempts: result.attempts,
        error: null,
      })
      .eq("id", menuId),
    "save menu",
  );
}

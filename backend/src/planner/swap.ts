/**
 * Swap one meal of a finished menu (see src/domain/swap.ts for the rules). The menu's ingredient list is loaded
 * from the database — never trusted from the client — so the lines the household has ticked off are the real ones.
 */
import { bookRecipe, type BookEntry } from "../domain/bookRecipe.js";
import { draftReplacement } from "../ai/agents.js";
import { AiError } from "../ai/client.js";
import { shortLifeIngredients } from "../board/guards.js";
import { addDays, withFreezeNote } from "../domain/grocery.js";
import { auditListCoverage } from "../domain/groceryCoverageAudit.js";
import { eggQuantityProblems, nutritionFeedback, recalculatePlanCalories } from "../domain/planningQuality.js";
import { validatePlanSafety } from "../domain/safety.js";
import {
  applySwap, freshRecipeId, planFromStored, reasonProblems, reconcileList,
  type ExistingLine, type Reconciled, type StoredPlan, type SwapReason,
} from "../domain/swap.js";
import type { Ingredient, Locale, PlanDraft, Recipe } from "../domain/types.js";
import { env } from "../env.js";
import { librarySwap } from "../library/planner.js";
import { HttpError } from "../http.js";
import { db, must } from "../supabase.js";
import { hasAllergies, requireAllergyService } from "./allergyHold.js";
import { loadIngredients, loadPreferences } from "./data.js";
import { allowedIngredients, listRow, MAX_ATTEMPTS, PlanningError, storedRecipe } from "./generate.js";

export interface SwapRequest {
  userId: string;
  menuId: string;
  day: number;
  mealIndex: number;
  reason: SwapReason;
  /** A recipe from the user's own book instead of a generated one. */
  draftId?: string;
}

interface MenuRow {
  id: string; status: string; start_date: string; days: number; household_portions: number; plan: StoredPlan; locale: Locale;
}

interface ListRow { id: string; ingredient_id: string; trip: number; quantity_needed: number; checked: boolean }

export interface SwapResult { recipe: ReturnType<typeof storedRecipe>; attempts: number }

export async function swapMeal(req: SwapRequest): Promise<SwapResult> {
  const menu = must(
    await db().from("menus")
      .select("id, status, start_date, days, household_portions, plan, locale")
      .eq("id", req.menuId).eq("user_id", req.userId).maybeSingle(),
    "load menu",
  ) as MenuRow | null;
  if (!menu) throw new HttpError(404, "not_found", "Menu not found");
  if (menu.status !== "ready" || !menu.plan) throw new HttpError(409, "menu_not_ready", "This menu is not ready yet");

  const prefs = await loadPreferences(req.userId);
  if (!prefs) throw new HttpError(409, "onboarding_incomplete", "Complete onboarding first");
  requireAllergyService(prefs);
  // The menu's own length and language; today's allergies, diet and exclusions (stricter is always safe).
  Object.assign(prefs, { days: menu.days, locale: menu.locale });

  const plan = planFromStored(menu.plan);
  const dayPlan = plan.days.find((d) => d.day === req.day);
  const slot = dayPlan?.meals[req.mealIndex];
  const rejected = slot && plan.recipes.find((r) => r.id === slot.recipeId);
  if (!dayPlan || !slot || !rejected) throw new HttpError(400, "no_such_meal", "That meal does not exist in this menu");
  // A later preference change cannot turn an existing full-day plan into a partial-plan validation bypass.
  prefs.mealsPerDay = Math.max(...plan.days.map((d) => d.meals.length));

  const [catalogue, rows, earlier] = await Promise.all([
    loadIngredients(),
    db().from("grocery_items").select("id, ingredient_id, trip, quantity_needed, checked").eq("menu_id", menu.id),
    db().from("menu_swaps").select("old_recipe_name").eq("menu_id", menu.id).eq("day", req.day).eq("meal_index", req.mealIndex),
  ]);
  const ingredients = shortLifeIngredients(catalogue);
  const existing: ExistingLine[] = (must(rows, "load ingredient list") as ListRow[]).map((r) => ({
    id: r.id, ingredientId: r.ingredient_id, trip: r.trip, quantity: Number(r.quantity_needed), checked: r.checked,
  }));
  // What the household already turned down for this very meal is not offered again.
  const turnedDown = [...new Set((must(earlier, "load earlier swaps") as { old_recipe_name: string }[]).map((s) => s.old_recipe_name))];
  const allowed = allowedIngredients({ prefs, ingredients });
  const allowedIds = new Set(allowed.map((i) => i.id));
  const portions = Number(menu.household_portions);
  const context: SwapContext = { menu, req, locale: prefs.locale, ingredients, portions, rejected };
  const lower = (name: string) => name.trim().toLowerCase();

  if (req.draftId) {
    const entry = must(await db().from("personal_recipe_drafts")
      .select("id, title, servings, ingredients_json, ingredients_text, instructions_text")
      .eq("id", req.draftId).eq("owner_id", req.userId).maybeSingle(), "load recipe book entry") as BookEntry | null;
    if (!entry) throw new HttpError(404, "recipe_not_found", "That recipe is not in your book");
    const built = bookRecipe(entry, slot.mealType, freshRecipeId(plan, `book-${entry.id.slice(0, 8)}`), ingredients, prefs);
    if (!built.ok) throw new PlanningError("unsafe", "This recipe cannot be used in the menu", { problems: built.problems });
    const recipe = built.recipe;
    const next = applySwap(plan, req.day, req.mealIndex, recipe);
    const reconciled = reconcileList(plan, next, existing, ingredients, portions, menu.start_date);
    const problems = [
      ...validatePlanSafety({ recipes: [recipe], days: [], notes: [] }, ingredients, allowedIds, prefs).map((v) => `${v.detail}`),
      ...lateProblems(recipe, reconciled),
      ...(lower(recipe.name) === lower(rejected.name) ? ["This is the meal being replaced."] : []),
    ];
    if (problems.length) throw new PlanningError("unsafe", "This recipe cannot replace the meal", { problems });
    return saveSwap(context, recipe, next, reconciled, 1);
  }

  // The recipe library first (code only); the AI only when no library recipe passes every check.
  const mode = hasAllergies(prefs) ? "library" : env().PLANNER;
  if (mode !== "ai") {
    const pick = librarySwap({ prefs, startDate: menu.start_date, ingredients, allowedIds, plan, day: req.day,
      mealIndex: req.mealIndex, reason: req.reason, existing, portions, rejectedNames: turnedDown,
      variationSeed: `${menu.id}|${turnedDown.length}` });
    if (pick.ok) return saveSwap(context, pick.recipe, pick.next, pick.reconciled, 1);
    if (mode === "library") {
      throw new PlanningError("no_recipes", "No library recipe fits this swap", { problems: pick.problems.slice(0, 10) });
    }
  }

  const others = [...new Set(plan.days.flatMap((d) => d.meals
    .filter((_, index) => !(d.day === req.day && index === req.mealIndex))
    .map((m) => plan.recipes.find((r) => r.id === m.recipeId)?.name ?? "")))].filter(Boolean);
  const refused = new Set(turnedDown.map(lower));
  let feedback: string[] = [];
  let lastProblem: PlanningError | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let draft: Omit<Recipe, "id">;
    try {
      draft = await draftReplacement({
        prefs, portions, ingredients: allowed, mealType: slot.mealType, day: req.day, reason: req.reason,
        rejected, otherMeals: others, turnedDown, feedback, owner: { userId: req.userId, menuId: menu.id },
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      if (err.reason === "timeout") throw new PlanningError("ai_failed", "The swap ran out of time; try again");
      lastProblem = new PlanningError("ai_failed", `Swap failed: ${err.message}`);
      feedback = [];
      continue;
    }
    const recipe = recalculatePlanCalories({ recipes: [{ ...draft, id: freshRecipeId(plan, rejected.id) }], days: [], notes: [] }, ingredients).recipes[0]!;
    const next = applySwap(plan, req.day, req.mealIndex, recipe);
    const safety = validatePlanSafety({ recipes: [recipe], days: [], notes: [] }, ingredients, allowedIds, prefs);
    const reconciled = reconcileList(plan, next, existing, ingredients, portions, menu.start_date);
    const problems = [
      ...nutritionFeedback(next, prefs, ingredients, true),
      ...eggQuantityProblems(next, portions),
      ...safety.map((v) => `${v.detail}. Do not use it.`),
      ...lateProblems(recipe, reconciled).map((p) => `${p}; use something that keeps.`),
      ...reasonProblems(req.reason, rejected, recipe),
      ...(refused.has(lower(recipe.name)) ? [`"${recipe.name}" was already turned down for this meal; suggest a different dish.`] : []),
    ];
    if (problems.length) {
      lastProblem = new PlanningError(safety.length ? "unsafe" : "ai_failed", "The replacement did not pass the checks", { problems });
      feedback = problems;
      continue;
    }
    return saveSwap(context, recipe, next, reconciled, attempt);
  }
  throw lastProblem ?? new PlanningError("ai_failed", "Swap failed");
}

/** Fresh food the new dish would use after it has spoiled. */
function lateProblems(recipe: Recipe, reconciled: Reconciled): string[] {
  const used = new Set([...recipe.ingredients, ...(recipe.addOns ?? []).flatMap((a) => a.ingredients)].map((x) => x.ingredientId));
  return reconciled.late.filter((l) => used.has(l.ingredientId))
    .map((l) => `${l.ingredientId} would spoil by ${l.cookBy}, before day ${l.day + 1}`);
}

const nameFn = (ingredients: Map<string, Ingredient>, locale: Locale) => (id: string) => {
  const i = ingredients.get(id);
  return i ? (locale === "bg" ? i.nameBg : i.nameEn) : id;
};

/** menus.plan after a swap: the new recipes and days, and the freezer note rebuilt for what now waits past its fridge life. */
export function swappedStoredPlan(
  stored: StoredPlan, next: PlanDraft, freeze: readonly string[], startDate: string, portions: number,
  ingredients: Map<string, Ingredient>, name: (ingredientId: string) => string, locale: Locale,
  cookFirst: (date: string) => string[],
) {
  return {
    ...stored,
    // The swap is accepted on the freezer rule, so the instruction to freeze must reach the household with it.
    notes: withFreezeNote(stored.notes ?? [], freeze, name, locale),
    recipes: next.recipes.map((r) => storedRecipe(r, name, portions, ingredients)),
    days: next.days.map((d) => {
      const date = addDays(startDate, d.day);
      return { day: d.day, date, meals: d.meals.map((m) => ({ meal_type: m.mealType, recipe_id: m.recipeId })), cook_first: cookFirst(date) };
    }),
  };
}

interface SwapContext {
  menu: MenuRow; req: SwapRequest; locale: Locale; ingredients: Map<string, Ingredient>; portions: number; rejected: Recipe;
}

async function saveSwap(ctx: SwapContext, recipe: Recipe, next: PlanDraft, reconciled: Reconciled, attempts: number): Promise<SwapResult> {
  const { menu, req, locale, ingredients, portions, rejected } = ctx;
  const name = nameFn(ingredients, locale);
  // The list as it will stand. For every ingredient the swap changed, what stays, what is rewritten and what is
  // added must cover the dishes of the swapped week. Lines the swap leaves alone are not its to judge.
  const gaps = auditListCoverage(next, ingredients, portions, {
    lines: [
      ...reconciled.keep.map((l) => ({ ingredientId: l.ingredientId, trip: l.trip, quantityNeeded: l.quantity })),
      ...reconciled.change.map((c) => c.line),
      ...reconciled.add,
    ],
    late: [],
  }, reconciled.touched);
  if (gaps.length) throw new PlanningError("ai_failed", "Cannot save an incomplete ingredient list", { problems: gaps });

  // A line whose amount changed is rewritten in place and keeps its id: the published Android app keeps every line it
  // has seen for a menu, so a line replaced by a new one would stay on the phone next to its replacement.
  const rewritten = await Promise.all(reconciled.change.map(async ({ id, line }) => {
    const hit = must(await db().from("grocery_items").update(listRow(line, ingredients.get(line.ingredientId)!, locale))
      .eq("id", id).eq("checked", false).select("id"), "rewrite list line") as { id: string }[];
    return { line, hit: hit.length > 0 };
  }));
  // A line ticked off while the swap ran keeps what the household bought; what the week needs now is added beside it.
  const added = [...reconciled.add, ...rewritten.filter((r) => !r.hit).map((r) => r.line)];
  if (added.length) {
    must(await db().from("grocery_items").insert(added.map((l) => ({
      menu_id: menu.id, user_id: req.userId, ...listRow(l, ingredients.get(l.ingredientId)!, locale),
    }))), "add list lines");
  }
  if (reconciled.drop.length) {
    // A line ticked off in the meantime stays: what the household already has is never taken off its list.
    must(await db().from("grocery_items").delete().in("id", reconciled.drop.map((l) => l.id)).eq("checked", false),
      "drop list lines");
  }

  const cookFirst = (date: string) =>
    reconciled.lines.filter((l) => l.risk === "high" && l.cookBy === date).map((l) => name(l.ingredientId));
  const storedPlan = swappedStoredPlan(menu.plan, next, reconciled.freeze, menu.start_date, portions, ingredients, name, locale, cookFirst);
  // A menu made before prices were removed still carries its totals; they no longer describe the list, so they go.
  must(await db().from("menus").update({
    plan: storedPlan, total_cost_eur: null, regular_cost_eur: null, savings_eur: null, cost_breakdown: null, price_data_stale: false,
  }).eq("id", menu.id), "save swapped menu");
  must(await db().from("menu_swaps").insert({
    menu_id: menu.id, user_id: req.userId, day: req.day, meal_index: req.mealIndex, reason: req.reason,
    old_recipe_name: rejected.name, new_recipe_name: recipe.name, old_difficulty: rejected.difficulty,
    new_difficulty: recipe.difficulty,
  }), "log swap");
  return { recipe: storedRecipe(recipe, name, portions, ingredients), attempts };
}

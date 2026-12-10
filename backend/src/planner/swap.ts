/**
 * Swap one meal of a finished menu (see src/domain/swap.ts for the rules). The current shopping
 * list is loaded from the database — never trusted from the client — so leftovers, ticked-off
 * items and the remaining budget are always the real ones.
 */
import { beginSwap, commitSwap, type Receipt } from "./atomicSwap.js";
import { rejectedIdentity } from "../domain/retailIdentity.js";
import { effectiveAllergies } from "../domain/safety.js";
import { assertReviewedLines, labelHold, requireLabelService, reviewedInventory } from "./labelInventory.js";
import { bookRecipe, type BookEntry } from "../domain/bookRecipe.js";
import { draftReplacement } from "../ai/agents.js";
import { AiError } from "../ai/client.js";
import { addDays, bestUnitPrices } from "../domain/grocery.js";
import { atHome, withPantry } from "../domain/pantry.js";
import { validatePlanSafety } from "../domain/safety.js";
import {
  applySwap, freshRecipeId, leftovers, planFromStored, reasonProblems, reconcileGrocery, withoutSlot,
  type ExistingLine, type StoredPlan, type SwapReason,
} from "../domain/swap.js";
import { loyaltyColumn, weighedColumns, type Recipe } from "../domain/types.js";
import { env } from "../env.js";
import { cartQuantityProblems, scrapsProblems, shortLifeIngredients } from "../board/guards.js";
import { littleMenuProblems } from "../library/littlePlanner.js";
import { eggQuantityProblems, menuPolicyProblems, nutritionFeedback, recalculatePlanCalories } from "../domain/planningQuality.js";
import { librarySwap } from "../library/planner.js";
import { HttpError } from "../http.js";
import { db, must } from "../supabase.js";
import { loadIngredients, loadOffers, loadPreferences, loadStores, withEstimates } from "./data.js";
import { allowedIngredients, MAX_ATTEMPTS, PlanningError, storedRecipe } from "./generate.js";

export interface SwapRequest {
  userId: string;
  menuId: string;
  day: number;
  mealIndex: number;
  reason: SwapReason;
  today: string;
  /** A recipe from the user's own book instead of a generated one. */
  draftId?: string;
  expectedRecipeId?: string;
  receipt?: Receipt;
}

interface MenuRow {
  id: string; status: string; start_date: string; days: number; budget_eur: number; store_ids: string[];
  household_portions: number; plan: StoredPlan; cost_breakdown: Record<string, unknown> | null; locale: "bg" | "en";
}

interface GroceryRow {
  id: string; ingredient_id: string; trip: number; packs: number; pack_size: number | null; quantity_needed: number;
  cost_eur: number; regular_cost_eur: number; checked: boolean; display_name: string; store_id: string | null;
  unit_price_eur: number; risk: string; cook_by: string | null; product_id: string | null; price_source: string; sold_by_weight: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const GROCERY_COLUMNS =
  "id, ingredient_id, trip, packs, pack_size, quantity_needed, cost_eur, regular_cost_eur, checked, display_name, store_id, unit_price_eur, risk, cook_by, product_id, price_source, sold_by_weight";

/** Pack size for rows saved before grocery_items.pack_size existed: from the stored cost breakdown. */
function packSizeOf(row: GroceryRow, breakdown: Record<string, unknown> | null): number {
  if (row.pack_size) return Number(row.pack_size);
  const lines = (breakdown?.lines as { ingredient_id: string; product: string; pack_size: number }[] | undefined) ?? [];
  const match = lines.find((l) => l.ingredient_id === row.ingredient_id && l.product === row.display_name) ??
    lines.find((l) => l.ingredient_id === row.ingredient_id);
  // Unknown: assume the packs hold exactly what was needed (never over-promises leftovers).
  return match?.pack_size ? Number(match.pack_size) : Number(row.quantity_needed) / row.packs;
}

export async function swapMeal(req: SwapRequest) {
  const token = await beginSwap(req.userId, req.menuId);
  if ((token !== null) !== Boolean(req.receipt) || (token !== null && !req.expectedRecipeId)) {
    throw new HttpError(503, "swap_unavailable", "Cannot verify the swap request.");
  }
  const menu = must(
    await db().from("menus")
      .select("id, status, start_date, days, budget_eur, store_ids, household_portions, plan, cost_breakdown, locale")
      .eq("id", req.menuId).eq("user_id", req.userId).maybeSingle(),
    "load menu",
  ) as MenuRow | null;
  if (!menu) throw new HttpError(404, "not_found", "Menu not found");
  if (menu.status !== "ready" || !menu.plan) throw new HttpError(409, "menu_not_ready", "This menu is not ready yet");

  const prefs = await loadPreferences(req.userId);
  if (!prefs) throw new HttpError(409, "onboarding_incomplete", "Complete onboarding first");
  requireLabelService(prefs);
  const allergies = effectiveAllergies(prefs).sort();
  // Older menus could silently omit pantry seasonings. An ingredient-only cart cannot prove the original labels.
  if (allergies.length && (req.draftId || JSON.stringify(menu.cost_breakdown?.reviewed_pack_allergies) !== JSON.stringify(allergies))) {
    throw labelHold(prefs);
  }
  // The menu's own budget, length and stores; today's allergies and diet (stricter is always safe).
  Object.assign(prefs, { budgetEur: Number(menu.budget_eur), days: menu.days, storeIds: menu.store_ids, locale: menu.locale });

  const plan = planFromStored(menu.plan);
  const dayPlan = plan.days.find((d) => d.day === req.day);
  const slot = dayPlan?.meals[req.mealIndex];
  const rejected = slot && plan.recipes.find((r) => r.id === slot.recipeId);
  if (!dayPlan || !slot || !rejected) throw new HttpError(400, "no_such_meal", "That meal does not exist in this menu");
  if (req.expectedRecipeId !== undefined && slot.recipeId !== req.expectedRecipeId) {
    throw new HttpError(409, "swap_conflict", "This dish has changed. Refresh the menu.");
  }
  // A later preference change cannot turn an existing full-day plan into a partial-plan validation bypass.
  prefs.mealsPerDay = Math.max(...plan.days.map((d) => d.meals.length));

  const stores = await loadStores(menu.store_ids);
  const [rawIngredients, liveOffers, rows] = await Promise.all([
    loadIngredients(),
    loadOffers(stores, req.today), // prices as they are now, for anything still to be bought
    db().from("grocery_items").select(GROCERY_COLUMNS).eq("menu_id", menu.id),
  ]);
  const scoped = shortLifeIngredients(rawIngredients);
  const inputs = reviewedInventory({ prefs, startDate: menu.start_date, stores, ingredients: scoped, offers: withEstimates(liveOffers, scoped, stores) });
  const { ingredients, offers } = inputs;
  if (allergies.length) prefs.pantry = [];
  const grocery = must(rows, "load grocery list") as GroceryRow[];
  if (grocery.some(row => rejectedIdentity(row.ingredient_id, row.display_name, row.product_id))) {
    throw new HttpError(409, "invalid_product_identity", "A saved grocery item no longer matches its ingredient.");
  }
  if (allergies.length) {
    // All checked and unchecked lines survive as possible leftovers. Never approve them by ingredient or display text alone.
    if (!grocery.length || grocery.some(row => row.sold_by_weight !== false || !row.product_id ||
      !["scraper","kzp_open_data"].includes(row.price_source) || !offers.byIngredient.get(row.ingredient_id)?.some(o =>
        o.productId === row.product_id && o.storeId === row.store_id && o.packSize === Number(row.pack_size) && o.name === row.display_name))) throw labelHold(prefs);
    const allRecipes = [...plan.recipes, ...(plan.little ?? []).flatMap(m => m.recipes)];
    if (allRecipes.some(r => [...r.ingredients, ...(r.addOns ?? []).flatMap(a => a.ingredients)].some(i => !ingredients.has(i.ingredientId)))) throw labelHold(prefs);
  }
  const existing: ExistingLine[] = grocery.map((r) => ({
    id: r.id, ingredientId: r.ingredient_id, trip: r.trip, packs: r.packs, packSize: packSizeOf(r, menu.cost_breakdown),
    cost: Number(r.cost_eur), regularCost: Number(r.regular_cost_eur), checked: r.checked,
  }));
  const home = atHome(prefs, ingredients);
  const prices = withPantry(bestUnitPrices(offers.byIngredient, prefs.avoidLowQuality), home);
  const cartIds = new Set([...existing.map((l) => l.ingredientId), ...home]);
  const available = new Map<string, number>();
  for (const l of existing) available.set(`${l.trip}:${l.ingredientId}`, (available.get(`${l.trip}:${l.ingredientId}`) ?? 0) + l.packs * l.packSize);
  const allowed = allowedIngredients(inputs, prices).filter((i) => cartIds.has(i.id));
  const allowedIds = new Set(allowed.map((i) => i.id));
  const portions = Number(menu.household_portions);
  const oldTotal = round2(existing.reduce((s, l) => s + l.cost, 0));
  const rest = withoutSlot(plan, req.day, req.mealIndex);
  const free = leftovers(rest, existing, ingredients, portions);
  const others = [...new Set(rest.days.flatMap((d) => d.meals.map((m) => plan.recipes.find((r) => r.id === m.recipeId)?.name ?? "")))]
    .filter(Boolean);

  const personalIds = new Set(plan.recipes.filter(r => r.id.startsWith("book-")).map(r => r.id));
  if (req.draftId) {
    const entry = must(await db().from("personal_recipe_drafts")
      .select("id, title, servings, ingredients_json, ingredients_text, instructions_text")
      .eq("id", req.draftId).eq("owner_id", req.userId).maybeSingle(), "load recipe book entry") as BookEntry | null;
    if (!entry) throw new HttpError(404, "recipe_not_found", "That recipe is not in your book");
    const built = bookRecipe(entry, slot.mealType, freshRecipeId(plan, `book-${entry.id.slice(0, 8)}`), ingredients, prefs);
    if (!built.ok) throw new PlanningError("unsafe", "This recipe cannot be used in the menu", { problems: built.problems });
    const recipe = built.recipe;
    personalIds.add(recipe.id);
    // Any ingredient the household may eat and the stores sell; extra packs may be bought within the budget.
    const bookAllowed = new Set(allowedIngredients(inputs, prices).map((i) => i.id));
    const next = applySwap(plan, req.day, req.mealIndex, recipe);
    const reconciled = reconcileGrocery(next, existing, ingredients, offers.byIngredient, portions, menu.start_date,
      prefs.avoidLowQuality, home);
    const used = new Set(recipe.ingredients.map((x) => x.ingredientId));
    const problems = [
      ...menuPolicyProblems(next, personalIds),
      ...littleMenuProblems(next.little, ingredients, prefs),
      ...eggQuantityProblems(next, portions),
      ...nutritionFeedback(next, prefs, ingredients, true),
      ...validatePlanSafety(next, ingredients, bookAllowed, prefs).map((v) => `${v.detail}`),
      ...reconciled.missing.map((id) => `${id} cannot be bought in the chosen stores.`),
      ...reconciled.late.filter((l) => used.has(l.ingredientId)).map((l) => `${l.ingredientId} would spoil before day ${l.day + 1}.`),
      ...(reconciled.total > prefs.budgetEur ? [`The list would cost ${reconciled.total.toFixed(2)} EUR, over the ${prefs.budgetEur.toFixed(2)} EUR budget.`] : []),
      ...(recipe.name.trim().toLowerCase() === rejected.name.trim().toLowerCase() ? ["This is the meal being replaced."] : []),
    ];
    if (problems.length) throw new PlanningError(reconciled.total > prefs.budgetEur ? "over_budget" : "unsafe", "This recipe cannot replace the meal", { problems });
    assertReviewedLines(inputs, reconciled.add);
    const swapsLeft = await saveSwap(token, grocery, menu, req, prefs.locale, ingredients, recipe, rejected, next, reconciled, stores, oldTotal);
    return { swapsLeft, recipe: storedRecipe(recipe, nameFn(ingredients, prefs.locale), portions, ingredients),
      extraCostEur: reconciled.extraCost, totalCostEur: reconciled.total, attempts: 1 };
  }

  // The recipe library first (code only); the AI only when no library recipe passes every check.
  const mode = allergies.length ? "library" : env().PLANNER;
  if (mode !== "ai") {
    const pick = librarySwap({ prefs, startDate: menu.start_date, ingredients, offersByIngredient: offers.byIngredient, prices,
      allowedIds, plan, day: req.day, mealIndex: req.mealIndex, reason: req.reason, existing, portions, oldTotal });
    if (pick.ok) {
      assertReviewedLines(inputs, pick.reconciled.add);
      const swapsLeft = await saveSwap(token, grocery, menu, req, prefs.locale, ingredients, pick.recipe, rejected, pick.next, pick.reconciled, stores, oldTotal);
      return { swapsLeft, recipe: storedRecipe(pick.recipe, nameFn(ingredients, prefs.locale), portions, ingredients),
        extraCostEur: pick.reconciled.extraCost, totalCostEur: pick.reconciled.total, attempts: 1 };
    }
    if (mode === "library") {
      const budget = pick.problems.some((p) => p.includes("over budget") || p.includes("more expensive"));
      throw new PlanningError(budget ? "over_budget" : "unsafe", "No library recipe fits this swap", { problems: pick.problems.slice(0, 10) });
    }
  }

  let feedback: string[] = [];
  let lastProblem: PlanningError | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let draft: Omit<Recipe, "id">;
    try {
      draft = await draftReplacement({
        prefs, portions, ingredients: allowed, prices, mealType: slot.mealType, day: req.day, reason: req.reason,
        rejected, otherMeals: others, leftovers: free, headroomEur: prefs.budgetEur - oldTotal, feedback,
        owner: { userId: req.userId, menuId: menu.id },
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      lastProblem = new PlanningError("ai_failed", `Swap failed: ${err.message}`);
      feedback = [];
      continue;
    }
    const recipe = recalculatePlanCalories({ recipes: [{ ...draft, id: freshRecipeId(plan, rejected.id) }], days: [], notes: [] }, ingredients).recipes[0]!;
    const next = applySwap(plan, req.day, req.mealIndex, recipe);
    const safety = validatePlanSafety(next, ingredients, allowedIds, prefs);
    const reconciled = reconcileGrocery(next, existing, ingredients, offers.byIngredient, portions, menu.start_date,
      prefs.avoidLowQuality, home);
    const used = new Set(recipe.ingredients.map((x) => x.ingredientId));
    const problems = [
      ...menuPolicyProblems(next, personalIds),
      ...littleMenuProblems(next.little, ingredients, prefs),
      ...eggQuantityProblems(next, portions),
      ...scrapsProblems(recipe, cartIds),
      ...cartQuantityProblems(next, ingredients, prefs, available, home, portions),
      ...nutritionFeedback(next, prefs, ingredients, true),
      ...safety.map((v) => `${v.detail}. Do not use it.`),
      ...reconciled.missing.map((id) => `${id} cannot be bought in the chosen stores.`),
      ...reconciled.late.filter((l) => used.has(l.ingredientId))
        .map((l) => `${l.ingredientId} would spoil by ${l.cookBy}, before day ${l.day + 1}; use something that keeps.`),
      ...(reconciled.total > prefs.budgetEur
        ? [`The extra items cost ${reconciled.extraCost.toFixed(2)} EUR, which puts the list ${(reconciled.total - prefs.budgetEur).toFixed(2)} EUR over budget.`]
        : []),
      ...reasonProblems(req.reason, rejected, recipe, oldTotal, reconciled.total),
      ...(reconciled.extraCost > 0.005 ? ["Scraps mode cannot buy any extra packs."] : []),
    ];
    if (problems.length) {
      lastProblem = new PlanningError(safety.length ? "unsafe" : "over_budget", "The replacement did not pass the checks", { problems });
      feedback = problems;
      continue;
    }
    assertReviewedLines(inputs, reconciled.add);
    const swapsLeft = await saveSwap(token, grocery, menu, req, prefs.locale, ingredients, recipe, rejected, next, reconciled, stores, oldTotal);
    return { swapsLeft, recipe: storedRecipe(recipe, nameFn(ingredients, prefs.locale), portions, ingredients), extraCostEur: reconciled.extraCost,
      totalCostEur: reconciled.total, attempts: attempt };
  }
  throw lastProblem ?? new PlanningError("ai_failed", "Swap failed");
}

const nameFn = (ingredients: Awaited<ReturnType<typeof loadIngredients>>, locale: "bg" | "en") => (id: string) => {
  const i = ingredients.get(id);
  return i ? (locale === "bg" ? i.nameBg : i.nameEn) : id;
};

async function saveSwap(
  token: string | null, grocery: GroceryRow[],
  menu: MenuRow, req: SwapRequest, locale: "bg" | "en", ingredients: Awaited<ReturnType<typeof loadIngredients>>,
  recipe: Recipe, rejected: Recipe, next: ReturnType<typeof applySwap>, reconciled: ReturnType<typeof reconcileGrocery>,
  stores: Awaited<ReturnType<typeof loadStores>>, oldTotal: number,
) {
  const name = nameFn(ingredients, locale);
  const portions = Number(menu.household_portions);
  const add = reconciled.add.map((l) => ({
      menu_id: menu.id,
      user_id: req.userId,
      ingredient_id: l.ingredientId,
      product_id: l.offer.productId,
      store_id: l.offer.storeId,
      ...weighedColumns(l.offer, l.offer.source === "baseline" ? name(l.ingredientId) : l.offer.name, locale),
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
    }));
  const drop = reconciled.drop.map(l => l.id);
  let rows: GroceryRow[];
  if (token !== null) {
    // Build the next breakdown without changing persisted state. SQL verifies
    // the optimistic token, row count, budget and totals in one transaction.
    rows = [...grocery.filter(r => !drop.includes(r.id)), ...add.map(r => ({
      ...r, id: "", checked: false, product_id: r.product_id ?? null,
      store_id: r.store_id ?? null, cook_by: r.cook_by ?? null,
    }))];
  } else {
    if (add.length) must(await db().from("grocery_items").insert(add), "add grocery items");
    if (drop.length) must(await db().from("grocery_items").delete().in("id", drop)
      .eq("menu_id", menu.id).eq("user_id", req.userId).eq("checked", false), "drop grocery items");
    rows = must(await db().from("grocery_items").select(GROCERY_COLUMNS).eq("menu_id", menu.id),
      "reload grocery list") as GroceryRow[];
  }
  const total = round2(rows.reduce((s, r) => s + Number(r.cost_eur), 0));
  const regularTotal = round2(rows.reduce((s, r) => s + Number(r.regular_cost_eur), 0));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const perStore = new Map<string, number>();
  for (const r of rows) perStore.set(r.store_id ?? "?", (perStore.get(r.store_id ?? "?") ?? 0) + Number(r.cost_eur));
  const costBreakdown = {
    ...(menu.cost_breakdown ?? {}),
    budget_eur: Number(menu.budget_eur),
    total_eur: total,
    regular_total_eur: regularTotal,
    savings_eur: round2(regularTotal - total),
    remaining_budget_eur: round2(Number(menu.budget_eur) - total),
    per_store: [...perStore].map(([id, t]) => ({ store_id: id, name: storeName.get(id) ?? id, total_eur: round2(t) })),
    lines: rows.map((r) => {
      const packSize = packSizeOf(r, menu.cost_breakdown);
      return {
        ingredient_id: r.ingredient_id,
        name: name(r.ingredient_id),
        product: r.display_name,
        packs: r.packs,
        pack_size: packSize,
        unit_price_eur: Number(r.unit_price_eur),
        regular_price_eur: round2(Number(r.regular_cost_eur) / r.packs),
        cost_eur: Number(r.cost_eur),
        saved_eur: round2(Number(r.regular_cost_eur) - Number(r.cost_eur)),
        formula: `${r.packs} × ${Number(r.unit_price_eur).toFixed(2)} € = ${Number(r.cost_eur).toFixed(2)} €`,
      };
    }),
  };
  const cookFirst = (date: string) =>
    rows.filter((r) => r.risk === "high" && r.cook_by === date).map((r) => name(r.ingredient_id));
  const storedPlan = {
    ...menu.plan,
    recipes: next.recipes.map((r) => storedRecipe(r, name, portions, ingredients)),
    days: next.days.map((d) => {
      const date = addDays(menu.start_date, d.day);
      return { day: d.day, date, meals: d.meals.map((m) => ({ meal_type: m.mealType, recipe_id: m.recipeId })), cook_first: cookFirst(date) };
    }),
  };
  const update = {
    plan: storedPlan, total_cost_eur: total, regular_cost_eur: regularTotal, savings_eur: round2(regularTotal - total),
    cost_breakdown: costBreakdown,
  };
  const audit = {
    menu_id: menu.id, user_id: req.userId, day: req.day, meal_index: req.mealIndex, reason: req.reason,
    old_recipe_name: rejected.name, new_recipe_name: recipe.name, old_difficulty: rejected.difficulty,
    new_difficulty: recipe.difficulty, extra_cost_eur: round2(total - oldTotal),
  };
  if (token !== null) {
    return commitSwap({
      ...req.receipt!,
      p_user: req.userId, p_menu: menu.id, p_token: token, p_menu_update: update, p_audit: audit,
      p_add: add, p_drop: drop,
    });
  }
  must(await db().from("menus").update(update).eq("id", menu.id).eq("user_id", req.userId), "save swapped menu");
  must(await db().from("menu_swaps").insert(audit), "log swap");
  return undefined;
}

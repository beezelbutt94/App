/**
 * Recipe swapping: replace ONE meal of a finished menu without disturbing the rest.
 *
 * The shopping list that already exists is treated as fixed state: packs on it are paid for (or
 * about to be), so the new recipe uses their leftovers for free; only the extra packs it needs cost
 * money, and they must fit the unspent budget. Items no meal needs any more are dropped from the
 * list, but only if the user has not ticked them off as bought.
 */
import { difficultyRank } from "./culinary.js";
import { addDays, chooseOffer, computeNeeds, freshness, offersForShoppingDate, TRIP_LENGTH_DAYS, type GroceryLine } from "./grocery.js";
import {
  effectivePrice, type Cuisine, type Diet, type Difficulty, type Ingredient, type MealType, type Offer, type PlanDraft, type Recipe,
  type RecipeUnit,
} from "./types.js";

export type SwapReason = "too_difficult" | "too_expensive" | "dislike_taste";
const EPS = 1e-9;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** The shape recipes and days are stored in (menus.plan). */
export interface StoredPlan {
  recipes: {
    id: string; name: string; meal_type: MealType; prep_minutes: number; kcal_per_portion: number; steps: string[];
    difficulty?: Difficulty; cuisine?: Cuisine; culinary_source_id?: string;
    ingredients: { ingredient_id: string; quantity_per_portion: number; unit: RecipeUnit }[];
    add_ons?: {
      diet: Diet; portions: number; note: string;
      ingredients: { ingredient_id: string; quantity_per_portion: number; unit: RecipeUnit }[];
    }[];
  }[];
  days: { day: number; date: string; meals: { meal_type: MealType; recipe_id: string }[]; cook_first?: string[] }[];
  notes?: string[];
  guidance?: string[];
  /** Menus of the household's babies and toddlers (see library/littlePlanner.ts); quantities are per child. */
  little_ones?: {
    stage: "baby" | "toddler"; children: number; from_months: number; notes?: string[];
    recipes: StoredPlan["recipes"];
    days: { day: number; date?: string; meals: { meal_type: MealType; recipe_id: string }[] }[];
  }[];
}

export function planFromStored(stored: StoredPlan): PlanDraft {
  const recipe = (r: StoredPlan["recipes"][number]): Recipe => ({
    id: r.id, name: r.name, mealType: r.meal_type, prepMinutes: r.prep_minutes, kcalPerPortion: r.kcal_per_portion,
    ...(typeof r.culinary_source_id === "string" ? { culinarySourceId: r.culinary_source_id } : {}),
    steps: r.steps, difficulty: r.difficulty ?? "moderate", cuisine: r.cuisine ?? "international",
    ingredients: r.ingredients.map((x) => ({ ingredientId: x.ingredient_id, quantityPerPortion: x.quantity_per_portion, unit: x.unit })),
    ...(r.add_ons?.length ? {
      addOns: r.add_ons.map((a) => ({
        diet: a.diet, portions: a.portions, note: a.note,
        ingredients: a.ingredients.map((x) => ({ ingredientId: x.ingredient_id, quantityPerPortion: x.quantity_per_portion, unit: x.unit })),
      })),
    } : {}),
  });
  const days = (list: { day: number; meals: { meal_type: MealType; recipe_id: string }[] }[]) => [...list].sort((a, b) => a.day - b.day)
    .map((d) => ({ day: d.day, meals: d.meals.map((m) => ({ mealType: m.meal_type, recipeId: m.recipe_id })) }));
  return {
    recipes: stored.recipes.map(recipe),
    days: days(stored.days),
    notes: stored.notes ?? [],
    // The babies' and toddlers' menu stays on the shopping list when a family dish is swapped.
    ...(stored.little_ones?.length ? {
      little: stored.little_ones.map((m) => ({ stage: m.stage, children: m.children, fromMonths: m.from_months,
        recipes: m.recipes.map(recipe), days: days(m.days), notes: m.notes ?? [] })),
    } : {}),
  };
}

/** A recipe id not used in the plan yet, derived from the one it replaces. */
export function freshRecipeId(plan: PlanDraft, base: string): string {
  const ids = new Set(plan.recipes.map((r) => r.id));
  for (let n = 1; ; n++) if (!ids.has(`${base}-s${n}`)) return `${base}-s${n}`;
}

/** Put `recipe` into one slot; the old recipe is removed if no other slot still uses it. */
export function applySwap(plan: PlanDraft, day: number, mealIndex: number, recipe: Recipe): PlanDraft {
  const days = plan.days.map((d) =>
    d.day !== day ? d : { ...d, meals: d.meals.map((m, i) => (i === mealIndex ? { ...m, recipeId: recipe.id } : m)) });
  const used = new Set(days.flatMap((d) => d.meals.map((m) => m.recipeId)));
  return { ...plan, recipes: [...plan.recipes.filter((r) => used.has(r.id)), recipe], days };
}

/** Plan with one slot emptied: what the rest of the week still needs. */
export function withoutSlot(plan: PlanDraft, day: number, mealIndex: number): PlanDraft {
  return { ...plan, days: plan.days.map((d) => (d.day !== day ? d : { ...d, meals: d.meals.filter((_, i) => i !== mealIndex) })) };
}

/** A line of the existing shopping list (grocery_items). */
export interface ExistingLine {
  id: string;
  ingredientId: string;
  trip: number;
  packs: number;
  packSize: number;
  cost: number;
  regularCost: number;
  checked: boolean;
}

const key = (ingredientId: string, trip: number) => `${ingredientId}:${trip}`;

function purchasedByKey(existing: ExistingLine[]): Map<string, number> {
  const bought = new Map<string, number>();
  for (const l of existing) bought.set(key(l.ingredientId, l.trip), (bought.get(key(l.ingredientId, l.trip)) ?? 0) + l.packs * l.packSize);
  return bought;
}

/** Already-bought quantity the rest of the plan does not use, per ingredient (base units). */
export function leftovers(
  rest: PlanDraft, existing: ExistingLine[], ingredients: Map<string, Ingredient>, portions: number,
): Map<string, number> {
  const bought = purchasedByKey(existing);
  for (const need of computeNeeds(rest, ingredients, portions)) {
    const k = key(need.ingredientId, need.trip);
    bought.set(k, (bought.get(k) ?? 0) - need.quantity);
  }
  const out = new Map<string, number>();
  for (const [k, qty] of bought) {
    if (qty <= EPS) continue;
    const id = k.slice(0, k.lastIndexOf(":"));
    out.set(id, (out.get(id) ?? 0) + qty);
  }
  return out;
}

export interface Reconciled {
  keep: ExistingLine[];
  drop: ExistingLine[]; // unticked lines no meal needs any more
  add: GroceryLine[]; // extra packs for the new recipe
  missing: string[];
  late: { ingredientId: string; day: number; cookBy: string }[];
  /** Meat and fish the swapped plan keeps past their fridge life: the household must freeze them on shopping day. */
  freeze: string[];
  total: number;
  extraCost: number;
}

/** The shopping list for the swapped plan, starting from what is already on it. */
export function reconcileGrocery(
  plan: PlanDraft,
  existing: ExistingLine[],
  ingredients: Map<string, Ingredient>,
  offersByIngredient: Map<string, Offer[]>,
  portions: number,
  startDate: string,
  avoidLowQuality: boolean,
  atHome: Set<string> = new Set(),
): Reconciled {
  const bought = purchasedByKey(existing);
  const needs = computeNeeds(plan, ingredients, portions);
  const needed = new Set(needs.map((n) => key(n.ingredientId, n.trip)));
  const add: GroceryLine[] = [];
  const missing: string[] = [];
  const late: Reconciled["late"] = [];
  const freeze = new Set<string>();

  for (const need of needs) {
    if (atHome.has(need.ingredientId)) continue; // already in the pantry
    const ing = ingredients.get(need.ingredientId)!;
    const tripStart = need.trip * TRIP_LENGTH_DAYS;
    // The same rule as the shopping list (fresh meat and fish frozen on shopping day keep the whole trip).
    const { cookBy, freezeBy, late: spoils } = freshness(ing, tripStart, need.lastDay, startDate);
    if (spoils) late.push(spoils);
    // Also for packs already on the list: a swap can move a meal that uses them to a later day.
    if (freezeBy) freeze.add(ing.id);
    const extra = need.quantity - (bought.get(key(need.ingredientId, need.trip)) ?? 0);
    if (extra <= EPS) continue;
    const choice = chooseOffer(extra, offersForShoppingDate(offersByIngredient.get(need.ingredientId) ?? [],
      addDays(startDate, tripStart)), avoidLowQuality, ing.baseUnit);
    if (!choice) {
      missing.push(need.ingredientId);
      continue;
    }
    const unitPrice = effectivePrice(choice.offer);
    add.push({
      ingredientId: ing.id,
      baseUnit: ing.baseUnit,
      trip: need.trip,
      shopOn: addDays(startDate, tripStart),
      offer: choice.offer,
      packs: choice.packs,
      quantityNeeded: extra,
      unitPrice: round2(unitPrice),
      cost: round2(choice.packs * unitPrice),
      regularCost: round2(choice.packs * choice.offer.price),
      isPromo: choice.offer.promoPrice !== null && choice.offer.promoPrice < choice.offer.price,
      risk: ing.perishability,
      cookBy,
      ...(freezeBy ? { freezeBy } : {}),
      leftover: choice.packs * choice.offer.packSize - extra,
      priceSource: choice.offer.source,
    });
  }

  const keep = existing.filter((l) => l.checked || needed.has(key(l.ingredientId, l.trip)));
  const drop = existing.filter((l) => !keep.includes(l));
  const extraCost = round2(add.reduce((s, l) => s + l.cost, 0));
  const total = round2(keep.reduce((s, l) => s + l.cost, 0) + extraCost);
  return { keep, drop, add, missing, late, freeze: [...freeze], total, extraCost };
}

/** Does the replacement honour why the user rejected the meal? Returns feedback for the Chef. */
export function reasonProblems(
  reason: SwapReason, oldRecipe: Recipe, newRecipe: Recipe, oldTotal: number, newTotal: number,
): string[] {
  const problems: string[] = [];
  if (newRecipe.name.trim().toLowerCase() === oldRecipe.name.trim().toLowerCase()) {
    problems.push(`"${newRecipe.name}" is the meal the user rejected; suggest a different dish.`);
  }
  if (reason === "too_difficult") {
    const easier = difficultyRank(newRecipe.difficulty) < difficultyRank(oldRecipe.difficulty) ||
      (oldRecipe.difficulty === "novice" && newRecipe.difficulty === "novice" && newRecipe.prepMinutes < oldRecipe.prepMinutes);
    if (!easier) {
      problems.push(`The user found a ${oldRecipe.difficulty} recipe too difficult; the new one must be an easier tier ` +
        `(it is ${newRecipe.difficulty}, ${newRecipe.prepMinutes} min).`);
    }
  }
  if (reason === "too_expensive" && newTotal > oldTotal + 0.005) {
    problems.push(`The swap must not make the shopping list more expensive: it would go from ${oldTotal.toFixed(2)} to ` +
      `${newTotal.toFixed(2)} EUR. Build the meal from the leftovers and the cheapest items.`);
  }
  return problems;
}

/**
 * Recipe swapping: replace ONE meal of a finished menu without disturbing the rest.
 *
 * The ingredient list follows the menu, and only where the swap changes it. The week's needs are worked out before
 * and after the swap. An ingredient both weeks need the same amount of keeps its lines as they are. Where the
 * amount changes, a line the household has ticked off always stays, its unticked line is rewritten in place, a line
 * is added only where there was none, and the unticked line of an ingredient the week no longer uses goes.
 */
import { difficultyRank } from "./culinary.js";
import { buildIngredientList, coverTolerance, listQuantity, SAME_WRITTEN_AMOUNT, type ListLine } from "./grocery.js";
import type { Cuisine, Diet, Difficulty, Ingredient, MealType, PlanDraft, Recipe, RecipeUnit } from "./types.js";

/**
 * Why the household rejected a dish. "too_expensive" is still sent by the published Android app; there are no
 * prices any more, so it only means "give me another dish".
 */
export type SwapReason = "too_difficult" | "too_expensive" | "dislike_taste";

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
    // The babies' and toddlers' menu stays on the ingredient list when a family dish is swapped.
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

/** A line of the existing ingredient list (grocery_items). */
export interface ExistingLine {
  id: string;
  ingredientId: string;
  trip: number;
  /** The amount written on the line, in base units (quantity_needed). */
  quantity: number;
  checked: boolean;
}

const key = (ingredientId: string, trip: number) => `${ingredientId}:${trip}`;

export interface Reconciled {
  /** The whole list of the swapped week, as it would be written from nothing. */
  lines: ListLine[];
  /** Lines that stay exactly as they are: ticked ones, and everything the swap did not touch. */
  keep: ExistingLine[];
  /** Unticked lines whose amount the swap changed. They are rewritten in place and keep their id. */
  change: { id: string; line: ListLine }[];
  /** Unticked lines the swapped week no longer needs. */
  drop: ExistingLine[];
  /** New lines, for ingredients that had no unticked line. */
  add: ListLine[];
  /** The lines the swap changed, as "ingredient:trip". Only these need checking afterwards. */
  touched: Set<string>;
  late: { ingredientId: string; day: number; cookBy: string }[];
  /** Meat and fish the swapped plan keeps past their fridge life: the household must freeze them on shopping day. */
  freeze: string[];
}

/**
 * The ingredient list after a swap, starting from what is already on it.
 *
 * Only what the swap changes is touched. An ingredient the week needs as much of as before keeps its lines exactly
 * as they are, whatever is written on them: a list is written once, and a menu made before prices were removed
 * can differ from what would be written today. Where the amount changes, the household's unticked line is rewritten
 * in place. It keeps its id, because the published Android app keeps every line it has seen for a menu and would
 * show a replaced line next to its replacement.
 */
export function reconcileList(
  previous: PlanDraft,
  next: PlanDraft,
  existing: ExistingLine[],
  ingredients: Map<string, Ingredient>,
  portions: number,
  startDate: string,
): Reconciled {
  const list = buildIngredientList(next, ingredients, portions, startDate);
  const before = new Map(buildIngredientList(previous, ingredients, portions, startDate).lines
    .map((line) => [key(line.ingredientId, line.trip), line.quantityNeeded]));
  const rowsByKey = new Map<string, ExistingLine[]>();
  for (const row of existing) {
    const k = key(row.ingredientId, row.trip);
    rowsByKey.set(k, [...(rowsByKey.get(k) ?? []), row]);
  }
  const kept = new Set<string>();
  const touched = new Set<string>();
  const change: Reconciled["change"] = [];
  const add: ListLine[] = [];
  const after = new Set<string>();
  for (const line of list.lines) {
    const k = key(line.ingredientId, line.trip);
    after.add(k);
    const rows = rowsByKey.get(k) ?? [];
    const was = before.get(k);
    if (was !== undefined && Math.abs(was - line.quantityNeeded) < SAME_WRITTEN_AMOUNT) {
      for (const row of rows) kept.add(row.id);
      continue;
    }
    touched.add(k);
    const ticked = rows.filter((row) => row.checked);
    const open = rows.filter((row) => !row.checked);
    // What the household has ticked off is already at home, whether or not the swapped week still uses it all.
    // Counted food is bought whole: a ticked "9.1 eggs" of an older menu is ten eggs in the fridge.
    const bought = ticked.reduce((sum, row) => sum + (line.baseUnit === "pc" ? Math.ceil(row.quantity - 1e-9) : row.quantity), 0);
    const remainder = line.quantityNeeded - bought;
    // With nothing ticked the line is the whole need, however small. A tolerance applies only to what is left over
    // after ticked lines, where a few grams' difference is rounding and not food to buy.
    if (ticked.length ? remainder <= coverTolerance(line.quantityNeeded, portions) : remainder <= 0) continue;
    const wanted = ticked.length ? listQuantity(remainder, line.baseUnit) : line.quantityNeeded;
    const first = open[0];
    if (!first) add.push({ ...line, quantityNeeded: wanted });
    else {
      kept.add(first.id);
      if (Math.abs(first.quantity - wanted) >= SAME_WRITTEN_AMOUNT) change.push({ id: first.id, line: { ...line, quantityNeeded: wanted } });
    }
  }
  // An ingredient the week used before the swap and does not use after it was touched too: its unticked lines go.
  // A line for something neither week accounts for is not the swap's to remove, and stays.
  for (const k of before.keys()) if (!after.has(k)) touched.add(k);
  const changed = new Set(change.map((c) => c.id));
  const drop = existing.filter((row) => !row.checked && !kept.has(row.id) && touched.has(key(row.ingredientId, row.trip)));
  const dropped = new Set(drop.map((row) => row.id));
  const keep = existing.filter((row) => !dropped.has(row.id) && !changed.has(row.id));
  const freeze = [...new Set(list.lines.filter((line) => line.freezeBy).map((line) => line.ingredientId))];
  return { lines: list.lines, keep, change, drop, add, touched, late: list.late, freeze };
}

/** Does the replacement honour why the user rejected the meal? Returns feedback for the Chef. */
export function reasonProblems(reason: SwapReason, oldRecipe: Recipe, newRecipe: Recipe): string[] {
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
  return problems;
}

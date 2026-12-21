/**
 * Recipe swapping: replace ONE meal of a finished menu without disturbing the rest.
 *
 * The ingredient list follows the menu. It is worked out again for the swapped week and compared with the list
 * that already exists: a line the household has ticked off always stays, a line that still says the right amount
 * is left exactly as it is, and the rest is replaced.
 */
import { difficultyRank } from "./culinary.js";
import { buildIngredientList, listQuantity, SAME_AMOUNT, type ListLine } from "./grocery.js";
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
  keep: ExistingLine[];
  drop: ExistingLine[]; // unticked lines the swapped week does not need as they are written
  add: ListLine[]; // new lines for the swapped week
  late: { ingredientId: string; day: number; cookBy: string }[];
  /** Meat and fish the swapped plan keeps past their fridge life: the household must freeze them on shopping day. */
  freeze: string[];
}

/** The ingredient list for the swapped plan, starting from what is already on it. */
export function reconcileList(
  plan: PlanDraft,
  existing: ExistingLine[],
  ingredients: Map<string, Ingredient>,
  portions: number,
  startDate: string,
): Reconciled {
  const list = buildIngredientList(plan, ingredients, portions, startDate);
  const rowsByKey = new Map<string, ExistingLine[]>();
  for (const row of existing) {
    const k = key(row.ingredientId, row.trip);
    rowsByKey.set(k, [...(rowsByKey.get(k) ?? []), row]);
  }
  const kept = new Set<string>();
  const add: ListLine[] = [];
  for (const line of list.lines) {
    const rows = rowsByKey.get(key(line.ingredientId, line.trip)) ?? [];
    const open = rows.filter((row) => !row.checked);
    // What the household has ticked off is already at home, whether or not the swapped week still uses it all.
    const remainder = line.quantityNeeded - rows.filter((row) => row.checked).reduce((sum, row) => sum + row.quantity, 0);
    if (remainder <= SAME_AMOUNT) continue;
    if (open.length === 1 && Math.abs(open[0]!.quantity - remainder) <= SAME_AMOUNT) {
      kept.add(open[0]!.id);
      continue;
    }
    add.push({ ...line, quantityNeeded: listQuantity(remainder, line.baseUnit) });
  }
  const keep = existing.filter((row) => row.checked || kept.has(row.id));
  const drop = existing.filter((row) => !row.checked && !kept.has(row.id));
  const freeze = [...new Set(list.lines.filter((line) => line.freezeBy).map((line) => line.ingredientId))];
  return { lines: list.lines, keep, drop, add, late: list.late, freeze };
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

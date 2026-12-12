import culinaryReferences from "../content/culinaryReferences.json";
import { menuDishNutrition, type DishNutrition } from "./dishNutrition";

/** A read-only projection of the persisted planner output. Unknown legacy data is never trusted as UI markup. */
export type IngredientView = { name: string; amount: string; approximate: boolean };
export type RecipeAddonView = { diet: string; note: string; ingredients: IngredientView[]; nutrition?: DishNutrition };
export type MealView = { kind: string; title: string; steps: string[]; minutes: number | null; recipeId?: string; culinaryReference?: string;
  ingredients?: IngredientView[]; addOns?: RecipeAddonView[]; nutrition?: DishNutrition };
export type DayView = { day: number; meals: MealView[] };
type Obj = Record<string, unknown>;
const record = (v: unknown): Obj => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};
const text = (v: unknown) => typeof v === "string" ? v : "";
const bounded = (v: unknown) => text(v).slice(0, 500);
/** Only a visual approximation for legacy piece-count vegetables, NEVER shopping or nutrition math.
 * Eggs and any unknown ingredient remain as pieces.
 */
const gramsPerPiece: Record<string, number> = Object.freeze({
  potatoes: 180, carrots: 80, onions: 120, tomatoes: 130, peppers: 140,
  cucumbers: 250, zucchini: 200, eggplant: 300,
  apples: 170, pears: 180, lemons: 120, oranges: 180, bananas: 120,
});
/** Only authored recipes supply source IDs. Saved data never supplies an href. */
const sources = new Map(Object.entries(culinaryReferences));
function lookupCulinaryReference(recipeId: string, sourceId: unknown): string | undefined {
  if (typeof sourceId !== "string" || !sources.has(sourceId) || !recipeId.startsWith(sourceId)) return undefined;
  const suffix = recipeId.slice(sourceId.length);
  return /^(?:-(?:breakfast|lunch|dinner|snack))?(?:-s[1-9][0-9]*)?$/.test(suffix)
    ? sources.get(sourceId) : undefined;
}
const numberBg = (n: number) => new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 2 }).format(n);
function ingredientViews(raw: unknown): IngredientView[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).map(item => {
    const row = record(item);
    const name = bounded(row.name) || "Неизвестна съставка";
    const id = text(row.ingredient_id);
    const unit = text(row.unit);
    const quantity = row.quantity_household;
    if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0) {
      return { name, amount: "количество не е налично", approximate: false };
    }
    const amount = numberBg(quantity);
    if (unit === "pc" && gramsPerPiece[id]) {
      const approximateGrams = Math.round(quantity * gramsPerPiece[id]! / 10) * 10;
      return { name, amount: amount + " бр. (≈ " + numberBg(approximateGrams) + " г)", approximate: true };
    }
    if (unit === "pc") return { name, amount: amount + " бр.", approximate: false };
    if (unit === "g") return { name, amount: amount + " г", approximate: false };
    if (unit === "ml") return { name, amount: amount + " мл", approximate: false };
    return { name, amount: amount + (unit ? " " + bounded(unit) : ""), approximate: false };
  });
}
function recipeAddons(raw: unknown): RecipeAddonView[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 10).map(value => {
    const addon = record(value);
    const nutrition = menuDishNutrition(addon.ingredients);
    return {
      diet: bounded(addon.diet) || "Отделна диета",
      note: bounded(addon.note),
      ingredients: ingredientViews(addon.ingredients),
      ...(nutrition ? { nutrition } : {}),
    };
  });
}
export type LittleMenuView = { stage: "baby" | "toddler"; children: number; notes: string[]; days: DayView[] };

/** The separate menus of the household's babies and toddlers, when the plan has them. Quantities are for those children. */
export function projectLittleOnes(plan: unknown): LittleMenuView[] {
  const list = record(plan).little_ones;
  if (!Array.isArray(list)) return [];
  return list.slice(0, 2).flatMap((raw) => {
    const menu = record(raw);
    const stage = menu.stage === "baby" || menu.stage === "toddler" ? menu.stage : null;
    const children = Number(menu.children);
    if (!stage || !Number.isInteger(children) || children < 1 || children > 12) return [];
    const days = projectWeek(menu);
    return days.length ? [{ stage, children, notes: planNotes(menu), days }] : [];
  });
}

/** What the planner wants the household to know about this menu (goal, promotions used, estimates, label checks). */
export function planNotes(plan: unknown): string[] {
  const notes = record(plan).notes;
  if (!Array.isArray(notes)) return [];
  return [...new Set(notes.filter((n): n is string => typeof n === "string" && n.trim().length > 0).map((n) => n.slice(0, 700)))].slice(0, 20);
}

export function projectWeek(plan: unknown): DayView[] {
  const source = record(plan);
  if (!Array.isArray(source.days) || !Array.isArray(source.recipes)) return [];
  const recipes = new Map<string, Obj>();
  for (const raw of source.recipes.slice(0, 300)) {
    const r = record(raw);
    if (text(r.id)) recipes.set(text(r.id), r);
  }
  return source.days.slice(0, 31).flatMap((raw, index) => {
    const day = record(raw);
    if (!Array.isArray(day.meals)) return [];
    const number = Number.isInteger(day.day) && Number(day.day) >= 0 && Number(day.day) <= 30 ? Number(day.day) : index;
    return [{
      day: number,
      meals: day.meals.slice(0, 5).map((rawMeal) => {
        const meal = record(rawMeal);
        const recipe = recipes.get(text(meal.recipe_id ?? meal.recipeId));
        const recipeId = text(meal.recipe_id ?? meal.recipeId);
        const culinaryReference = lookupCulinaryReference(recipeId, recipe?.culinary_source_id);
        const nutrition = menuDishNutrition(recipe?.ingredients, recipeId);
        return {
          ...(culinaryReference ? { culinaryReference } : {}),
          ...(nutrition ? { nutrition } : {}),
          ...(recipe && /^[\w-]{1,120}$/.test(recipeId) ? { recipeId } : {}),
          kind: bounded(meal.meal_type ?? meal.mealType) || "Хранене",
          title: bounded(recipe?.name) || "Рецептата не е налична",
          steps: Array.isArray(recipe?.steps) ? recipe.steps.filter((s): s is string => typeof s === "string").slice(0, 30).map(s => s.slice(0, 1000)) : [],
          minutes: Number.isFinite(recipe?.prep_minutes ?? recipe?.prepMinutes) && Number(recipe?.prep_minutes ?? recipe?.prepMinutes) >= 0 ? Number(recipe?.prep_minutes ?? recipe?.prepMinutes) : null,
          ...(Array.isArray(recipe?.ingredients) ? { ingredients: ingredientViews(recipe.ingredients) } : {}),
          ...(Array.isArray(recipe?.add_ons) ? { addOns: recipeAddons(recipe.add_ons) } : {}),
        };
      }),
    }];
  });
}
const bulgarianDate = new Intl.DateTimeFormat("bg-BG", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
function menuDayDate(start: string, offset: number): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isInteger(offset) || offset < 0 || offset > 30) return null;
  const day = new Date(start + "T12:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== start) return null;
  day.setUTCDate(day.getUTCDate() + offset);
  return day;
}
export function dateForDay(start: string, offset: number): string {
  return menuDayDate(start, offset)?.toISOString().slice(0, 10) ?? start;
}
export function formatMenuDay(start: string, offset = 0): string {
  const day = menuDayDate(start, offset);
  return day ? bulgarianDate.format(day) : start;
}
export type ExportLine = {
  display_name: string; quantity_needed: number; unit: string; packs: number;
  cost_eur: number; checked: boolean; price_source: string;
};
function csvField(input: string): string {
  // Excel/LibreOffice can evaluate a cell beginning with =, +, -, @, or a tab as a formula.
  const safe = /^[\s\u0000-\u001f]*[=+@\-]/.test(input) ? "'" + input : input;
  return '"' + safe.replace(/"/g, '""') + '"';
}
export function groceryCsv(rows: ExportLine[]): string {
  const header = ["Продукт", "Необходимо количество", "Мярка", "Опаковки", "Цена EUR", "Купено", "Източник"];
  const result = [header.map(csvField).join(",")];
  for (const r of rows) result.push([
    r.display_name, String(r.quantity_needed), r.unit, String(r.packs),
    String(r.cost_eur), r.checked ? "Да" : "Не", r.price_source,
  ].map(csvField).join(","));
  return "\uFEFF" + result.join("\r\n") + "\r\n";
}

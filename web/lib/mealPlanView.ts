import culinaryReferences from "../content/culinaryReferences.json";

/** A read-only projection of the persisted planner output. Unknown legacy data is never trusted as UI markup. */
export type IngredientView = { name: string; amount: string; approximate: boolean };
export type RecipeAddonView = { diet: string; note: string; ingredients: IngredientView[] };
export type MealView = { kind: string; title: string; steps: string[]; minutes: number | null; recipeId?: string; culinaryReference?: string;
  ingredients?: IngredientView[]; addOns?: RecipeAddonView[] };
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
    return {
      diet: bounded(addon.diet) || "Отделна диета",
      note: bounded(addon.note),
      ingredients: ingredientViews(addon.ingredients),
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

// Menus made before the site became recipe-only carry notes about prices, promotions, the budget, the chosen
// shops and foods at home. The site shows none of that any more, and some of those notes are no longer true (the
// list of ingredients now holds everything the recipes use). When a stored menu is shown, the sentences about
// those subjects are left out and the rest of the note stays.
const RETIRED_SUBJECTS: RegExp[] = [
  /промоци|оферт|бюджет|килер|касата|магазин|по-евтин|по-ниска сметка|ползват от вкъщи/iu,
  /(?<!\p{L})цен(?:а|и|ата|ите|ово|ови|овите)(?!\p{L})/iu,
  /\b(?:budgets?|promotions?|promotional|promoted|prices?|cheaper|dearer|pantry|checkout|grocery bill|stores|shops)\b/i,
  /\buse them from home\b/i,
];
// One old note explains why a meal is empty, which still matters; only its mention of the shops goes.
const REWORDED: [RegExp, string][] = [
  [/при избраните магазини и ограничения/giu, "при тези ограничения"],
  [/with the chosen stores and restrictions/gi, "with these restrictions"],
];
// The one caution worth keeping from a note that opens with a retired subject.
const STILL_TRUE = /не е потвърдено като пълноценен|not verified as a complete individual diet/i;

/** A stored note without what it says about prices, promotions, the budget, shops or foods at home; "" when nothing is left. */
export function withoutRetiredSubjects(note: string): string {
  const reworded = REWORDED.reduce((text, [from, to]) => text.replace(from, to), note).trim();
  const sentences = reworded.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}„“"])/u);
  const retired = (sentence: string) => RETIRED_SUBJECTS.some((subject) => subject.test(sentence));
  const first = sentences.findIndex(retired);
  if (first < 0) return reworded;
  // A note that opens with a retired subject goes on to list shops and products ("бул. ...", "10 бр. ..."), so what
  // follows cannot be trusted to be a sentence of its own. Only the caution above is kept from it.
  if (first === 0) return sentences.filter((sentence) => STILL_TRUE.test(sentence) && !retired(sentence)).join(" ");
  return sentences.slice(0, first).join(" ");
}

/** What the planner wants the household to know about this menu (the goal it followed, storage and label checks). */
export function planNotes(plan: unknown): string[] {
  const notes = record(plan).notes;
  if (!Array.isArray(notes)) return [];
  const shown = notes.filter((n): n is string => typeof n === "string").map((n) => withoutRetiredSubjects(n.slice(0, 700))).filter((n) => n.length > 0);
  return [...new Set(shown)].slice(0, 20);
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
        return {
          ...(culinaryReference ? { culinaryReference } : {}),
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

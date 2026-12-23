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
// shops and foods at home. The site shows none of that any more. When a stored menu is shown, the sentences about
// those subjects are left out and every other sentence stays, because the rest can be advice that still matters
// (how long cooked food keeps, what to check on a label).
const RETIRED_SUBJECTS: RegExp[] = [
  /промоци|оферт|бюджет|килер|касата|евтин|по-ниска сметка|ползват от вкъщи/iu,
  /(?:избран\p{L}*|допълнителн\p{L}*|друг\p{L}*)\s+магазин/iu,
  /(?<!\p{L})цен(?:а|и|ата|ите|ово|ови|овите)(?!\p{L})/iu,
  /(?<!\p{L})(?:по-)?скъп\p{L}{0,3}(?!\p{L})/iu,
  /спест\p{L}*\s+(?:\p{L}+\s+)?пари/iu,
  /€|\bEUR\b|(?<!\p{L})(?:лв|лева|евро)(?!\p{L})/iu,
  /\b(?:budgets?|promotions?|promotional|promoted|prices?|priced|cheap(?:er|est)?|dearer|expensive|inexpensive|affordable|costs?|pantry|checkout|grocery bill)\b/i,
  /\b(?:chosen|selected|additional|other|more|your) (?:stores|shops)\b/i,
  /\bsav(?:e|es|ed|ing) (?:you )?money\b/i,
  /\buse them from home\b/i,
];
// Two old notes say something that is still true of the menu they belong to; only their mention of the shops goes.
// The first explains why a meal is empty. The second names seasonings the old planner left out of both the recipe's
// ingredient table and the list, so the note is the only place that names them.
const REWORDED: [RegExp, string][] = [
  [/при избраните магазини и ограничения/giu, "при тези ограничения"],
  [/with the chosen stores and restrictions/gi, "with these restrictions"],
  [/Избраните магазини нямат цени за: (.+?)\. Рецептите ги ползват от вкъщи, затова ги няма в списъка за пазаруване\./gu,
    "Рецептите ползват и: $1. Тях ги няма в списъка за пазаруване."],
  [/The chosen stores have no prices for: (.+?)\. The recipes use them from home, so they are not on the shopping list\./g,
    "The recipes also use: $1. They are not on the shopping list."],
];
// Notes that are nothing but a list of shops or products with prices. Such a list breaks into pieces at its
// abbreviations ("бул. ...", "10 бр. ..."), so the whole note goes and no piece of it is left behind.
const PRICE_LISTS = /^(?:В списъка за покупки влизат продукти в промоция|Менюто използва продукти в промоция|Сглобени ястия от промоциите|Няма цени за|Продукти с ориентировъчни цени|Избраните магазини нямат цени|The shopping list uses promotional prices|Quick plates put together from this week's promotions|No prices for|Items with estimated prices|The chosen stores have no prices)/iu;

/** A stored note without what it says about prices, promotions, the budget, shops or foods at home; "" when nothing is left. */
export function withoutRetiredSubjects(note: string): string {
  const reworded = REWORDED.reduce((text, [from, to]) => text.replace(from, to), note).trim();
  if (PRICE_LISTS.test(reworded)) return "";
  const sentences = reworded.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}„“"])/u);
  const kept = sentences.filter((sentence) => !RETIRED_SUBJECTS.some((subject) => subject.test(sentence)));
  return kept.length === sentences.length ? reworded : kept.join(" ");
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

/**
 * Deterministic list maths: how much of every ingredient the household's recipes need, which shopping trip it
 * belongs to, and when fresh food has to be cooked or frozen. Recipes only: no products, prices or shops.
 */
import type { BaseUnit, Ingredient, Locale, PlanDraft, Perishability, RecipeIngredient, RecipeUnit } from "./types.js";

export const TRIP_LENGTH_DAYS = 7;
const EPS = 1e-9;

export function toBaseQuantity(quantity: number, unit: RecipeUnit): number {
  return unit === "pc" ? quantity : quantity / 1000; // g -> kg, ml -> l (density 1)
}

export const addDays = (isoDate: string, days: number): string => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Fresh meat and fresh fish keep only 1-2 days in the fridge, but households freeze them on shopping day: frozen, they
 * keep the whole weekly trip. Without this, meat could only be planned for the first two days of every week.
 */
export const FREEZER_DAYS = 7;
export const freezable = (ing: Pick<Ingredient, "category" | "perishability">) =>
  ing.perishability !== "stable" && (ing.category === "meat" || ing.category === "fish");
/** Days an ingredient can be used after shopping, counting the freezer for meat and fish. */
export const usableDays = (ing: Pick<Ingredient, "category" | "perishability" | "shelfLifeDays">) =>
  freezable(ing) ? Math.max(ing.shelfLifeDays, FREEZER_DAYS) : ing.shelfLifeDays;

/**
 * When an ingredient bought at the start of a trip must be eaten (or frozen), for a need whose last day is `lastDay`.
 * The one rule for the shopping list and for a swapped menu's additions, so both agree on what is late.
 */
export function freshness(ing: Ingredient, tripStart: number, lastDay: number, startDate: string):
  { cookBy: string | null; freezeBy: string | null; late: { ingredientId: string; day: number; cookBy: string } | null } {
  if (ing.perishability === "stable") return { cookBy: null, freezeBy: null, late: null };
  const freshOffset = tripStart + ing.shelfLifeDays - 1;
  const cookByOffset = tripStart + usableDays(ing) - 1;
  return {
    // Highly perishable items must be cooked by the last day they are used (never later than spoilage).
    cookBy: addDays(startDate, Math.min(cookByOffset, lastDay)),
    freezeBy: lastDay > freshOffset && freezable(ing) ? addDays(startDate, freshOffset) : null,
    late: lastDay > cookByOffset ? { ingredientId: ing.id, day: lastDay, cookBy: addDays(startDate, cookByOffset) } : null,
  };
}

/** Stable items are bought once on the first trip; perishables on the trip that covers the meal. */
export function tripFor(ing: Ingredient, day: number, totalDays: number): number {
  const lastsWholePlan = ing.perishability === "stable" || ing.shelfLifeDays >= totalDays + 2;
  return lastsWholePlan ? 0 : Math.floor(day / TRIP_LENGTH_DAYS);
}

/**
 * Route whole days within a weekly trip. A food that cannot be frozen takes precedence
 * over a shorter fridge date on meat that the shopping list explicitly routes to the freezer.
 */
export function frontLoadPerishables(plan: PlanDraft, ingredients: Map<string, Ingredient>): PlanDraft {
  const recipes = new Map(plan.recipes.map(r => [r.id, r]));
  const urgency = (day: PlanDraft["days"][number]) => {
    let deadline = Infinity, fridge = Infinity;
    for (const meal of day.meals) {
      const recipe = recipes.get(meal.recipeId);
      if (!recipe) continue;
      for (const item of [...recipe.ingredients, ...(recipe.addOns ?? []).flatMap(a => a.ingredients)]) {
        const ing = ingredients.get(item.ingredientId);
        if (!ing || ing.perishability === "stable") continue;
        deadline = Math.min(deadline, usableDays(ing));
        fridge = Math.min(fridge, ing.shelfLifeDays);
      }
    }
    return { deadline, fridge };
  };
  const ordered = [...plan.days].sort((a, b) => a.day - b.day);
  const out: PlanDraft["days"] = [];
  for (let start = 0; start < ordered.length; start += TRIP_LENGTH_DAYS) {
    const window = ordered.slice(start, start + TRIP_LENGTH_DAYS).map((d, i) => ({ d, i, ...urgency(d) }));
    window.sort((a, b) => a.deadline - b.deadline || a.fridge - b.fridge || a.i - b.i);
    window.forEach((w, k) => out.push({ ...w.d, day: start + k }));
  }
  const candidate = { ...plan, days: out };
  // Match shopping-list deadlines, including children's menus and household add-ons.
  // Keep the original order if the heuristic introduces a new late item or makes its last use later.
  const lateUses = (p: PlanDraft) => new Map(computeNeeds(p, ingredients, 1).flatMap(n => {
    const ing = ingredients.get(n.ingredientId)!;
    return ing.perishability !== "stable" && n.lastDay >= n.trip * TRIP_LENGTH_DAYS + usableDays(ing)
      ? [[n.trip + ":" + n.ingredientId, n.lastDay] as const] : [];
  }));
  const after = lateUses(candidate);
  if (after.size) {
    const before = lateUses(plan);
    for (const [key, last] of after) if (last > (before.get(key) ?? -1)) return plan;
  }
  return candidate;
}

export interface Need {
  ingredientId: string;
  trip: number;
  quantity: number; // base units, whole household
  firstDay: number;
  lastDay: number;
}

/** Sum the household's need per ingredient and shopping trip. */
export function computeNeeds(plan: PlanDraft, ingredients: Map<string, Ingredient>, portions: number): Need[] {
  const recipes = new Map(plan.recipes.map((r) => [r.id, r]));
  const totalDays = plan.days.length;
  const needs = new Map<string, Need>();
  const add = (item: RecipeIngredient, eaters: number, day: number) => {
    const ing = ingredients.get(item.ingredientId);
    if (!ing) return;
    const trip = tripFor(ing, day, totalDays);
    const key = `${ing.id}:${trip}`;
    const qty = toBaseQuantity(item.quantityPerPortion, item.unit) * eaters;
    const need = needs.get(key) ?? { ingredientId: ing.id, trip, quantity: 0, firstDay: day, lastDay: day };
    need.quantity += qty;
    need.firstDay = Math.min(need.firstDay, day);
    need.lastDay = Math.max(need.lastDay, day);
    needs.set(key, need);
  };
  for (const day of plan.days) {
    for (const meal of day.meals) {
      const recipe = recipes.get(meal.recipeId);
      if (!recipe) continue;
      // The shared base feeds everyone; each add-on only its diet group.
      for (const item of recipe.ingredients) add(item, portions, day.day);
      for (const a of recipe.addOns ?? []) for (const item of a.ingredients) add(item, a.portions, day.day);
    }
  }
  // Babies and toddlers eat their own menu: every quantity there is for one child.
  for (const menu of plan.little ?? []) {
    const own = new Map(menu.recipes.map((r) => [r.id, r]));
    for (const day of menu.days) for (const meal of day.meals) {
      for (const item of own.get(meal.recipeId)?.ingredients ?? []) add(item, menu.children, day.day);
    }
  }
  return [...needs.values()];
}

/** One line of the ingredient list: what the recipes of one shopping trip need of one ingredient. */
export interface ListLine {
  ingredientId: string;
  baseUnit: BaseUnit;
  trip: number;
  shopOn: string;
  /** Amount for the whole household in base units (kg, l); whole pieces for food counted by the piece. */
  quantityNeeded: number;
  risk: Perishability;
  cookBy: string | null;
  /** Meat or fish used after its fridge life: freeze it by this date (shopping day) and thaw it the day before. */
  freezeBy?: string | null;
}

export interface IngredientList {
  lines: ListLine[];
  late: { ingredientId: string; day: number; cookBy: string }[]; // used after it would spoil
}

/** List amounts are written to the gram or millilitre: two written amounts less than half of that apart are the same. */
export const SAME_WRITTEN_AMOUNT = 0.0005;

/** After what the household already bought, a gram and a half more is rounding, not food to buy. */
export const SAME_AMOUNT = 0.0015;

/**
 * How far what is on a list may fall short of the amount needed and still cover it.
 *
 * A menu row keeps the household's portion factor to two decimals. Lines written before the planner worked with that
 * very factor can therefore differ from today's arithmetic by up to 0.005 of a portion, which is this share of the
 * amount. The tolerance is never more than half the amount itself, so a missing line of one gram is still missing.
 */
export function coverTolerance(required: number, portions: number): number {
  const factorRounding = portions > 0 ? (required * 0.005) / portions : 0;
  return Math.min(Math.max(SAME_AMOUNT, factorRounding), required / 2);
}

/**
 * A need as it is written on the list. Pieces (eggs) cannot be bought in fractions, so they are rounded up to a
 * whole count; weights and volumes keep the recipe amount to the gram or millilitre.
 */
export function listQuantity(quantity: number, baseUnit: BaseUnit): number {
  return baseUnit === "pc" ? Math.ceil(quantity - EPS) : Math.round(quantity * 1000) / 1000;
}

/** The ingredient list of a plan: one line per ingredient and shopping trip, with its cook-by and freeze-by dates. */
export function buildIngredientList(
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
  portions: number,
  startDate: string,
): IngredientList {
  const lines: ListLine[] = [];
  const late: IngredientList["late"] = [];
  for (const need of computeNeeds(plan, ingredients, portions)) {
    const ing = ingredients.get(need.ingredientId)!;
    const quantityNeeded = listQuantity(need.quantity, ing.baseUnit);
    if (!(quantityNeeded > 0)) continue;
    const tripStart = need.trip * TRIP_LENGTH_DAYS;
    const { cookBy, freezeBy, late: spoils } = freshness(ing, tripStart, need.lastDay, startDate);
    if (spoils) late.push(spoils);
    lines.push({
      ingredientId: ing.id,
      baseUnit: ing.baseUnit,
      trip: need.trip,
      shopOn: addDays(startDate, tripStart),
      quantityNeeded,
      risk: ing.perishability,
      cookBy,
      ...(freezeBy ? { freezeBy } : {}),
    });
  }
  return { lines, late };
}

const decimal = (n: number, locale: Locale) => (locale === "bg" ? String(n).replace(".", ",") : String(n));
const roundUp = (n: number, step: number) => Math.ceil(n / step - EPS) * step;

/**
 * An amount as a cook reads it on a list: "650 г", "1,25 кг", "200 мл", "3 бр.". Rounded up, never down, so the
 * list cannot ask for less than the recipes use: to 10 g or ml under a kilogram or litre, to 50 g or ml above.
 */
export function formatAmount(quantity: number, baseUnit: BaseUnit, locale: Locale): string {
  if (baseUnit === "pc") return `${Math.ceil(quantity - EPS)} ${locale === "bg" ? "бр." : "pcs"}`;
  const small = baseUnit === "kg" ? (locale === "bg" ? "г" : "g") : (locale === "bg" ? "мл" : "ml");
  const large = baseUnit === "kg" ? (locale === "bg" ? "кг" : "kg") : (locale === "bg" ? "л" : "l");
  const thousandths = Math.round(quantity * 1000);
  if (thousandths < 1000) {
    const rounded = roundUp(thousandths, 10);
    if (rounded < 1000) return `${rounded} ${small}`;
  }
  return `${decimal(roundUp(thousandths, 50) / 1000, locale)} ${large}`;
}

/** How a line reads on the list: the ingredient and the amount the recipes need, e.g. "Картофи · 650 г". */
export const listLabel = (ing: Pick<Ingredient, "nameBg" | "nameEn" | "baseUnit">, quantity: number, locale: Locale): string =>
  `${locale === "bg" ? ing.nameBg : ing.nameEn} · ${formatAmount(quantity, ing.baseUnit, locale)}`;

// How the freezer note starts in each language; a saved plan's note is recognised by it when a swap rebuilds it.
const FREEZE_NOTE_START = { bg: "Замрази в деня на пазаруване:", en: "Freeze on shopping day:" } as const;
const isFreezeNote = (note: string) => note.startsWith(FREEZE_NOTE_START.bg) || note.startsWith(FREEZE_NOTE_START.en);
const freezeNote = (items: string[], locale: "bg" | "en") => locale === "bg"
  ? `${FREEZE_NOTE_START.bg} ${items.join(", ")}. Размрази в хладилника вечерта преди ястието.`
  : `${FREEZE_NOTE_START.en} ${items.join(", ")}. Thaw it in the fridge the evening before the meal.`;

/** One note naming the meat and fish to put in the freezer on shopping day. */
export function freezeNotes(grocery: Pick<IngredientList, "lines">, name: (ingredientId: string) => string, locale: "bg" | "en"): string[] {
  const items = [...new Set(grocery.lines.filter((l) => l.freezeBy).map((l) => name(l.ingredientId)))];
  return items.length ? [freezeNote(items, locale)] : [];
}

/**
 * A saved plan's notes with the freezer note rebuilt for the meat and fish that now wait past their fridge life.
 * A swap changes which those are: the note keeps its place, appears when it was missing, and goes when nothing waits.
 */
export function withFreezeNote(
  notes: readonly string[], ingredientIds: readonly string[], name: (ingredientId: string) => string, locale: "bg" | "en",
): string[] {
  const at = notes.findIndex(isFreezeNote);
  const rest = notes.filter((note) => !isFreezeNote(note));
  const items = [...new Set(ingredientIds.map(name))];
  if (!items.length) return rest;
  const note = freezeNote(items, locale);
  return at < 0 ? [...rest, note] : [...rest.slice(0, at), note, ...rest.slice(at)];
}

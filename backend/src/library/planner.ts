/**
 * Menus from the recipe library, built by code: no AI call, the same answer for the same inputs, and every rule
 * the AI path is held to (diet, allergies, freshness) checked by the same functions.
 *
 * How a menu is built: the recipes this household may eat are the ones whose every ingredient is allowed (diet,
 * allergies, exclusions, child safety). Portions are sized to the household's calorie target. Slots are filled day
 * by day and variety leads: no dish twice in a day or on two days running, the main protein rotates, and dishes
 * built on the household's favourite foods come first. Fresh meat and fish only land on the days they keep for
 * after shopping. A balance pass then trades dishes until every day has its vegetables, energy and protein.
 */
import { excludedFoodInText } from "../domain/foodExclusions.js";
import { mealTypesFor } from "../ai/agents.js";
import { buildIngredientList, usableDays, toBaseQuantity, type IngredientList } from "../domain/grocery.js";
import { adultCalorieTarget, dietPortions, menuPortions } from "../domain/household.js";
import { excessiveProduceProblems } from "../domain/produceQuantity.js";
import { ADULT_PRODUCE_GOAL_G, adultCarbCeiling, adultFatCeiling, eggQuantityProblems, menuVarietyProblems, maxEggsForDays, nutritionFeedback, nutritionShortfallNote, planningAdvice, recipeEggsPerPortion, recipeProfile } from "../domain/planningQuality.js";
import { addOnExclusionReason, effectiveAllergies, exclusionReason, findAllergenWords, validatePlanSafety } from "../domain/safety.js";
import { applySwap, freshRecipeId, reasonProblems, reconcileList, type ExistingLine, type Reconciled, type SwapReason } from "../domain/swap.js";
import type { AddOn, Diet, Ingredient, MealType, PlanDraft, PlanDay, Preferences, Recipe } from "../domain/types.js";
import { LIBRARY, type LibraryRecipe, type Protein } from "./recipes.js";
import { COMPOSED_MEALS } from "./composedMeals.js";
import { littleMenuProblems, littleMenus } from "./littlePlanner.js";

export interface LibraryInputs {
  prefs: Preferences;
  startDate: string;
  ingredients: Map<string, Ingredient>;
  /** Ingredients the household may use at all (allowedIngredients in planner/generate.ts). */
  allowedIds: Set<string>;
}

export type LibraryPlan =
  | { ok: true; plan: PlanDraft; list: IngredientList }
  | { ok: false; reason: "no_recipes" | "unsafe"; problems: string[]; retryable?: boolean };

/** Every recipe the library offers: the cooked dishes and the quick plates put together from ready products. */
export const ALL_RECIPES: readonly LibraryRecipe[] = [...LIBRARY, ...COMPOSED_MEALS];

/** A library recipe ready for one household: localised, calories computed, add-ons for mixed diets. */
export interface Candidate {
  recipe: Recipe;
  lib: LibraryRecipe;
  /** Days (0-based) it can be cooked on without an ingredient spoiling first. */
  fitsDay: (day: number) => boolean;
  /** Protein in one adult portion, g. */
  protein: number;
  /** The dish uses one of the foods the household said it likes. */
  hasFavorite: boolean;
}

// Below the repeated-dish penalty. One favorite in a shared dish is enough to earn the full preference.
const FAVORITE_BONUS = 0.3;
const MEAT_FISH: Protein[] = ["chicken", "turkey", "pork", "beef", "mince", "fish"];
const LAND_MEAT: Protein[] = ["chicken", "turkey", "pork", "beef", "mince"];
/** A meal is a meal: one apple is not a snack plan, and two ingredients are not a lunch. */
const MIN_INGREDIENTS: Record<MealType, number> = { breakfast: 2, lunch: 4, dinner: 4, snack: 2 };
export const isProperMeal = (lib: Pick<LibraryRecipe, "ingredients">, mealType: MealType) => lib.ingredients.length >= MIN_INGREDIENTS[mealType];
const PLANT_MAINS: Protein[] = ["veg", "legumes", "tofu"];

/**
 * Sides for diet groups who eat what the shared dish leaves out (meat eaters next to a vegan, say). Only foods that
 * keep all week, so a side never spoils before its day.
 */
const SIDES: { id: string; qty: number; unit: "g" | "pc"; note: { bg: string; en: string } }[] = [
  { id: "hake", qty: 150, unit: "g", note: {
    bg: "Изпечете хека отделно на тиган с малко сол и го сервирайте към ястието.",
    en: "Pan-fry the hake separately with a little salt and serve it with the dish." } },
  { id: "tuna_canned", qty: 80, unit: "g", note: {
    bg: "Сервирайте отцедената риба тон отделно към ястието.",
    en: "Serve the drained tuna on the side." } },
  { id: "eggs", qty: 2, unit: "pc", note: {
    bg: "Изпържете яйцата отделно и ги сервирайте към ястието.",
    en: "Fry the eggs separately and serve them with the dish." } },
];

const strictPrefs = (prefs: Preferences): Preferences => ({ ...prefs, allergies: effectiveAllergies(prefs) });

/** How a day's calories are spread over its meals (normalised over the meals the household actually eats). */
/** A day's energy should come at least this much from protein and at most this much from fat. */
export const MIN_PROTEIN_SHARE = 0.12;
export const MAX_FAT_SHARE = 0.35;
/** Eggs per adult a week before the balance step looks for other protein. */
export const MAX_EGGS_PER_WEEK = 10;

const KCAL_SHARE: Record<MealType, number> = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };

/** Portions are scaled to the calorie target within these bounds, so a dish never turns into a trough or a taste. */
const MIN_SCALE = 0.75;
const MAX_SCALE = 1.75;

function kcalTarget(prefs: Preferences, mealType: MealType): number {
  const types = mealTypesFor(prefs.mealsPerDay);
  const total = types.reduce((s, t) => s + KCAL_SHARE[t], 0);
  return (adultCalorieTarget(prefs) * KCAL_SHARE[mealType]) / total;
}

/** High-protein diets: at least 120 g of protein per adult a day, or 22% of the calories if that is more. */
export function proteinTargetPerDay(prefs: Preferences): number {
  return Math.max(120, (adultCalorieTarget(prefs) * 0.22) / 4);
}

/** Quantities stay readable after scaling: 5 g steps for bigger amounts, half units for eggs and pinches. */
function roundQuantity(q: number, unit: "g" | "ml" | "pc"): number {
  if (unit === "pc") return Math.max(0.5, Math.round(q * 2) / 2);
  return q >= 20 ? Math.round(q / 5) * 5 : Math.max(0.5, Math.round(q * 2) / 2);
}

function kcalOf(items: Recipe["ingredients"], ingredients: Map<string, Ingredient>): number {
  return Math.round(items.reduce((s, x) => s + toBaseQuantity(x.quantityPerPortion, x.unit) * (ingredients.get(x.ingredientId)?.kcalPerUnit ?? 0), 0));
}

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

function proteinOf(items: Recipe["ingredients"], ingredients: Map<string, Ingredient>): number {
  return items.reduce((s, x) => s + toBaseQuantity(x.quantityPerPortion, x.unit) * (ingredients.get(x.ingredientId)?.proteinPerUnit ?? 0), 0);
}

/** The side each diet group gets with a plant-based shared main, or none when the shared dish already suits them. */
function sidesFor(lib: LibraryRecipe, inp: LibraryInputs): AddOn[] | undefined {
  const groups = dietPortions(inp.prefs);
  if (groups.length < 2 || !PLANT_MAINS.includes(lib.protein) || !lib.meals.some((m) => m === "lunch" || m === "dinner")) return undefined;
  const strict = strictPrefs(inp.prefs);
  const addOns: AddOn[] = [];
  for (const g of groups) {
    const options = SIDES.filter((s) => {
      const ing = inp.ingredients.get(s.id);
      // Something this group may eat that the shared table may not (otherwise it would be in the dish already).
      return ing && inp.allowedIds.has(s.id) && exclusionReason(ing, strict) !== null && addOnExclusionReason(ing, strict, g.diet) === null;
    });
    if (!options.length) continue;
    // The dish decides which of the suitable sides it gets, so the same dish always comes with the same side.
    const side = options[hash(lib.id) % options.length]!;
    addOns.push({ diet: g.diet as Diet, portions: g.portions, note: side.note[inp.prefs.locale],
      ingredients: [{ ingredientId: side.id, quantityPerPortion: side.qty, unit: side.unit }] });
  }
  return addOns.length ? addOns : undefined;
}

/** The library recipes this household can eat, for one meal type. */
export function candidates(inp: LibraryInputs, mealType: MealType): Candidate[] {
  const { prefs, ingredients, allowedIds } = inp;
  const strict = strictPrefs(prefs);
  const totalDays = prefs.days;
  const favorites = new Set(prefs.preferredIngredients ?? []);
  const excludedFood = excludedFoodInText(strict, ingredients);
  const out: Candidate[] = [];
  for (const lib of ALL_RECIPES) {
    if (!lib.meals.includes(mealType)) continue;
    if (strict.allergies.length && lib.retailLabelReview === "pending") continue;
    if (!isProperMeal(lib, mealType)) continue;
    // Every ingredient as the recipe is written. Anything the household may not eat rules the recipe out.
    const safe = (id: string) => { const ing = ingredients.get(id); return !!ing && allowedIds.has(id) && exclusionReason(ing, strict) === null; };
    if (!lib.ingredients.every(([id]) => safe(id))) continue;
    const quantities = new Map<string, { quantityPerPortion: number; unit: Recipe["ingredients"][number]["unit"] }>();
    for (const [id, quantityPerPortion, unit] of lib.ingredients) {
      const had = quantities.get(id);
      quantities.set(id, { quantityPerPortion: (had?.quantityPerPortion ?? 0) + quantityPerPortion, unit });
    }
    const written = [...quantities].map(([ingredientId, x]) => ({ ingredientId, ...x }));
    // One adult portion as written in the library, scaled to this household's calorie target for the meal.
    const kcal = kcalOf(written, ingredients);
    const scale = kcal > 0 ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, kcalTarget(prefs, mealType) / kcal)) : 1;
    const items = written.map((x) => ({
      ...x,
      quantityPerPortion: lib.wholeEggPerServing && x.ingredientId === "eggs"
        ? x.quantityPerPortion : roundQuantity(x.quantityPerPortion * scale, x.unit),
    }));
    const addOns = sidesFor(lib, inp);
    const recipe: Recipe = {
      id: lib.id, name: lib.name[prefs.locale], mealType, ingredients: items, steps: lib.steps[prefs.locale],
      prepMinutes: lib.prepMinutes, kcalPerPortion: kcalOf(items, ingredients), difficulty: lib.difficulty, cuisine: lib.cuisine,
      ...(lib.culinaryReference ? { culinarySourceId: lib.id } : {}),
      ...(addOns ? { addOns } : {}),
    };
    // Belt and braces: the text must not name anything the household is allergic to (library.test.ts checks it too).
    const text = [recipe.name, ...recipe.steps, ...(addOns ?? []).map((a) => a.note)].join(" \n ");
    if (excludedFood(text) || findAllergenWords(text, strict.allergies).length) continue;
    const used = [...items, ...(addOns ?? []).flatMap((a) => a.ingredients)].map((x) => ingredients.get(x.ingredientId)!);
    // Same rule as the ingredient list: what does not last the whole plan is bought weekly and must be eaten in time.
    // Meat and fish count with the freezer (see usableDays): bought on shopping day, frozen, cooked later that week.
    const keepsDays = Math.min(...used.map((i) => (i.perishability === "stable" || i.shelfLifeDays >= totalDays + 2 ? Infinity : usableDays(i))));
    const protein = proteinOf(items, ingredients);
    const hasFavorite = items.some((item) => favorites.has(item.ingredientId));
    out.push({ recipe, lib, protein, hasFavorite, fitsDay: (day) => day % 7 <= keepsDays - 1 });
  }
  return out;
}

interface Slot { day: number; index: number; mealType: MealType }

/** Recipes on a day other than the slot itself. */
const othersOn = (days: PlanDay[], day: number, except: number) =>
  (days[day]?.meals ?? []).filter((_, i) => i !== except).map((m) => m.recipeId).filter(Boolean);

interface Attempt { jitter: number; strictNeighbours: boolean }

/**
 * Most varied first: a strong per-generation variation and no dish on two days running (whatever meal it was).
 * A household whose diet leaves too few dishes for that gets the same planner with less variation and the older
 * neighbour rule (the same dish in the same meal slot), so a narrow choice is never failed for the sake of variety.
 */
const VARIETY: Attempt[] = [
  { jitter: 0.45, strictNeighbours: true },
  { jitter: 0.15, strictNeighbours: true },
  { jitter: 0.15, strictNeighbours: false },
  { jitter: 0, strictNeighbours: false },
];

export function planFromLibrary(inp: LibraryInputs, variationSeed = ""): LibraryPlan {
  let last: LibraryPlan | null = null;
  for (const variety of VARIETY) {
    last = planOnce(inp, variationSeed, variety);
    if (last.ok) return last;
    // Too few recipes for this household, or a rule no other choice of dishes can meet: stop here.
    if (last.reason === "no_recipes" || !last.retryable) return last;
  }
  return last!;
}

function planOnce(inp: LibraryInputs, variationSeed: string, attempt: Attempt): LibraryPlan {
  const { prefs, ingredients, startDate } = inp;
  const types = mealTypesFor(prefs.mealsPerDay);
  const portions = menuPortions(prefs);
  const pools = new Map<MealType, Candidate[]>(types.map((t) => [t, candidates(inp, t)]));
  const byId = new Map<string, Candidate>();
  for (const pool of pools.values()) for (const c of pool) byId.set(`${c.recipe.mealType}:${c.lib.id}`, c);
  const eggsPerRecipe = new Map([...byId].map(([id, candidate]) => [id, recipeEggsPerPortion(candidate.recipe, portions)]));
  const hardEggCap = maxEggsForDays(prefs.days);

  const slots: Slot[] = [];
  for (let day = 0; day < prefs.days; day++) types.forEach((mealType, index) => slots.push({ day, index, mealType }));
  const uncovered = slots.filter((s) => !pools.get(s.mealType)!.some((c) => c.fitsDay(s.day)));
  if (uncovered.length) {
    return { ok: false, reason: "no_recipes", problems: [...new Set(uncovered.map((s) => `No library recipe fits ${s.mealType} on day ${s.day + 1}`))] };
  }

  // Ids in the plan are "<meal type>:<library id>" internally; the same dish can be breakfast and a snack.
  const days: PlanDay[] = Array.from({ length: prefs.days }, (_, day) => ({ day, meals: types.map((mealType) => ({ mealType, recipeId: "" })) }));
  const key = (c: Candidate) => `${c.recipe.mealType}:${c.lib.id}`;
  // Babies and toddlers get their own menu, decided first.
  const little = littleMenus(inp, variationSeed);
  const draftOf = (d: PlanDay[]): PlanDraft => {
    const used = new Set(d.flatMap((x) => x.meals.map((m) => m.recipeId)).filter(Boolean));
    return {
      recipes: [...used].map((k) => ({ ...byId.get(k)!.recipe, id: k })),
      days: d.map((x) => ({ day: x.day, meals: x.meals.filter((m) => m.recipeId) })),
      notes: [],
      ...(little.menus.length ? { little: little.menus } : {}),
    };
  };
  const seed = hash(`${startDate}|${prefs.diet}|${prefs.allergies.join(",")}|${variationSeed}`);
  // Strong enough that two generations for the same household differ, small next to the safety and balance rules,
  // which stay hard or dominant. Every variety cost below is on one scale: a repeated dish costs 0.6.
  const jitter = (c: Candidate, s: Slot) => ((hash(`${seed}|${key(c)}|${s.day}|${s.index}`) % 1000) / 1000) * attempt.jitter;
  const proteinOf = (recipeId: string) => byId.get(recipeId)?.lib.protein;

  /** Hard rules, then a relaxed fallback so a small pool never leaves a slot empty. */
  const allowedIn = (c: Candidate, s: Slot, d: PlanDay[], strict: boolean): boolean => {
    if (!c.fitsDay(s.day)) return false;
    // The soft variety penalty was insufficient: production menus reached 114 eggs.
    // This cap also applies to the relaxed fallback attempts and mixed-diet add-ons.
    const eggsElsewhere = d.reduce((sum, day) => sum + day.meals.reduce((subtotal, meal, index) =>
      subtotal + (day.day === s.day && index === s.index ? 0 : (eggsPerRecipe.get(meal.recipeId) ?? 0)), 0), 0);
    if (eggsElsewhere + (eggsPerRecipe.get(`${c.recipe.mealType}:${c.lib.id}`) ?? 0) > hardEggCap + 0.01) return false;
    if (othersOn(d, s.day, s.index).some((r) => r.split(":")[1] === c.lib.id)) return false; // never twice in a day
    if (!strict) return true;
    // Not on two days running either, whichever meal it was (a dinner repeated as the next day's lunch counts).
    const near = [s.day - 1, s.day + 1].flatMap((x) => (d[x]?.meals ?? []).map((m) => m.recipeId));
    return attempt.strictNeighbours ? !near.some((r) => r.split(":")[1] === c.lib.id) : !near.includes(key(c));
  };

  const isMain = (t: MealType) => t === "lunch" || t === "dinner";
  const eatsMeat = !["vegan", "vegetarian"].includes(prefs.diet);
  const wantsDailyMeat = eatsMeat && !["pescatarian", "keto", "low_carb"].includes(prefs.diet);
  const proteinTarget = prefs.diet === "high_protein" ? proteinTargetPerDay(prefs) : 0;
  const varietyCost = (c: Candidate, s: Slot, d: PlanDay[]): number => {
    const k = key(c);
    const elsewhere = d.flatMap((x) => x.meals.filter((_, i) => !(x.day === s.day && i === s.index)));
    let cost = elsewhere.filter((m) => m.recipeId === k).length * 0.6;
    if (c.hasFavorite) cost -= FAVORITE_BONUS;
    const protein = c.lib.protein;
    if (isMain(s.mealType)) {
      // Rotate the main protein through the week: beans, chicken, fish, vegetables, pork...
      cost += elsewhere.filter((m) => isMain(m.mealType) && proteinOf(m.recipeId) === protein).length * 0.15;
    }
    // Meat eaters expect meat or fish on the table, and tofu is a vegetarian's dish in Bulgaria.
    if (eatsMeat && isMain(s.mealType)) {
      if (MEAT_FISH.includes(protein)) cost -= 0.25;
      if (protein === "tofu") cost += 0.2;
      // A meat-eating household gets meat at least once a day: a day whose other main has none pulls this one to meat.
      if (wantsDailyMeat && !othersOn(d, s.day, s.index).some((r) => LAND_MEAT.includes(proteinOf(r)!))) {
        cost += LAND_MEAT.includes(protein) ? -0.3 : 0.1;
      }
    }
    if (MEAT_FISH.includes(protein) || protein === "legumes") {
      if (othersOn(d, s.day, s.index).some((r) => proteinOf(r) === protein)) cost += 0.35;
      if ((d[s.day - 1]?.meals ?? []).some((m) => proteinOf(m.recipeId) === protein)) cost += 0.1;
    }
    // High protein: every meal is steered towards its share of the day's protein target.
    if (proteinTarget) {
      const target = proteinTarget * kcalTarget(prefs, s.mealType) / adultCalorieTarget(prefs);
      cost += 1.5 * Math.max(0, 1 - c.protein / target);
    }
    return cost + jitter(c, s);
  };

  // 1. Greedy: each slot gets the dish that adds the most variety to the week so far.
  for (const s of slots) {
    const pool = pools.get(s.mealType)!;
    const legal = pool.filter((c) => allowedIn(c, s, days, true));
    const options = legal.length ? legal : pool.filter((c) => allowedIn(c, s, days, false));
    let best: { c: Candidate; score: number } | null = null;
    for (const c of options) {
      const score = varietyCost(c, s, days);
      if (!best || score < best.score) best = { c, score };
    }
    // Every recipe that fits this day is already on it (a very small pool): no varied menu is possible.
    if (!best) {
      return { ok: false, reason: "no_recipes", problems: [`Not enough different library recipes for ${s.mealType} on day ${s.day + 1}`] };
    }
    days[s.day]!.meals[s.index]!.recipeId = key(best.c);
  }

  // 2. Balance. These are menu-variety goals, not medical nutrition requirements. A restricted diet
  // may not cover every group; safety and freshness remain hard limits.
  const vegetables = new Set(["carrots", "cabbage", "tomatoes", "canned_tomatoes", "tomato_passata", "peppers",
    "spinach", "frozen_spinach", "frozen_peas", "frozen_mixed_veg", "zucchini", "pumpkin", "cucumbers",
    "lettuce", "mushrooms", "leeks"]);
  const starches = new Set(["potatoes", "rice", "pasta", "bulgur", "bread_white", "bread_wholegrain", "oats"]);
  const family = (p: Protein): string => ["chicken", "turkey"].includes(p) ? "poultry" :
    ["pork", "beef", "mince"].includes(p) ? "red_meat" : p;
  const profile = new Map([...byId].map(([id, c]) => [id, {
    family: family(c.lib.protein), dish: c.lib.id, kcal: c.recipe.kcalPerPortion, protein: c.protein,
    eggs: c.recipe.ingredients.reduce((sum, x) => sum + (x.ingredientId === "eggs" ? x.quantityPerPortion : 0), 0),
    nutrition: recipeProfile(c.recipe, ingredients),
    veg: c.recipe.ingredients.reduce((sum, x) => sum + (vegetables.has(x.ingredientId) ? x.quantityPerPortion : 0), 0),
    starch: c.recipe.ingredients.filter((x) => starches.has(x.ingredientId))
      .sort((a, b) => b.quantityPerPortion - a.quantityPerPortion)[0]?.ingredientId,
  }]));
  const mainSlots = slots.filter((s) => isMain(s.mealType)).length;
  const families = new Set([...byId.values()].filter((c) => isMain(c.recipe.mealType)).map((c) => family(c.lib.protein)));
  const familyLimit = Math.ceil(mainSlots * Math.max(0.4, 1 / Math.max(1, families.size)));
  // "High vitamin" asks for more vegetables and fruit a day than the general reference.
  const vitamin = prefs.menuStyle === "high_vitamin";
  const dailyVegGoal = Math.min(vitamin ? 300 : 200, types.filter(isMain).length * (vitamin ? 150 : 100));
  const produceGoal = vitamin ? ADULT_PRODUCE_GOAL_G + 150 : ADULT_PRODUCE_GOAL_G;
  const proteinAverage = () => days.reduce((sum, d) => sum + d.meals.reduce((n, m) => n + profile.get(m.recipeId)!.protein, 0), 0) / days.length;
  const keepProtein = proteinTarget > 0 ? Math.min(proteinTarget, proteinAverage()) : 0;
  // Days with at least one meat main. The balance pass below may not trade them away.
  const meatDays = () => days.filter((d) => d.meals.some((m) => isMain(m.mealType) && LAND_MEAT.includes(proteinOf(m.recipeId)!))).length;
  const keepMeatDays = wantsDailyMeat ? meatDays() : 0;
  const balanceCost = (): number => {
    let penalty = 0;
    let eggs = 0;
    const groups = new Map<string, number>(), dishes = new Map<string, number>(), staples = new Map<string, number>();
    for (const d of days) {
      let veg = 0, kcal = 0, protein = 0, fat = 0, carbs = 0, produce = 0;
      let knownMacros = true;
      for (const m of d.meals) {
        const p = profile.get(m.recipeId)!;
        veg += p.veg; kcal += p.kcal; protein += p.protein; eggs += p.eggs;
        produce += p.nutrition.produceG;
        if (p.nutrition.macros) { fat += p.nutrition.macros.fat_g; carbs += p.nutrition.macros.carbs_g; }
        else knownMacros = false;
        dishes.set(p.dish, (dishes.get(p.dish) ?? 0) + 1);
        if (isMain(m.mealType)) {
          groups.set(p.family, (groups.get(p.family) ?? 0) + 1);
          if (p.starch) staples.set(p.starch, (staples.get(p.starch) ?? 0) + 1);
        }
      }
      penalty += 4 * (Math.max(0, dailyVegGoal - veg) / 100) ** 2;
      if (prefs.mealsPerDay >= 3) penalty += 3 * (Math.max(0, produceGoal - produce) / 100) ** 2;
      penalty += 4 * (Math.max(0, adultCalorieTarget(prefs) * 0.9 - kcal) / 200) ** 2;
      penalty += 4 * (Math.max(0, kcal - adultCalorieTarget(prefs) * 1.1) / 200) ** 2;
      if (proteinTarget) penalty += 5 * (Math.max(0, proteinTarget - protein) / 20) ** 2;
      // General adult planning goals. Restricted diets keep their intent; children are not assessed against these.
      if (kcal > 0 && knownMacros) {
        const carbLimit = adultCarbCeiling(prefs);
        if (carbLimit !== null && carbs > carbLimit + 0.01) {
          // A strict diet constraint must dominate soft egg/variety/produce goals, then minimize the excess.
          penalty += 1000 + 20 * ((carbs - carbLimit) / 10) ** 2;
        }
        penalty += 4 * (Math.max(0, MIN_PROTEIN_SHARE - (protein * 4) / kcal) / 0.03) ** 2;
        if (adultFatCeiling(prefs) !== null) {
          penalty += 4 * (Math.max(0, (fat * 9) / kcal - MAX_FAT_SHARE) / 0.04) ** 2;
          penalty += 2 * (Math.max(0, 0.2 - (fat * 9) / kcal) / 0.04) ** 2;
        }
      }
    }
    for (const count of groups.values()) penalty += 2 * Math.max(0, count - familyLimit) ** 2;
    // Eggs are easy protein, but not every meal: about ten per adult a week at most (scaled to the plan length).
    penalty += 0.5 * Math.max(0, eggs - (MAX_EGGS_PER_WEEK * days.length) / 7);
    // And not too few: a week of mains should draw on at least four protein families when the diet allows them.
    penalty += 12 * Math.max(0, Math.min(4, families.size) - groups.size);
    for (const count of dishes.values()) penalty += 0.8 * Math.max(0, count - 2) ** 2;
    for (const count of staples.values()) penalty += 0.4 * Math.max(0, count - Math.ceil(mainSlots / 2)) ** 2;
    return penalty;
  };
  // The balance pass fixes real imbalances, not every last fraction of a point: past BALANCED the menu is left as the
  // varied greedy pass built it. Among equally good fixes the seed decides (balanceNoise), so two generations for
  // the same household do not converge on the same "optimal" week.
  const BALANCED = 0.5;
  const balanceNoise = (c: Candidate, s: Slot) => ((hash(`${seed}|balance|${key(c)}|${s.day}|${s.index}`) % 1000) / 1000) * 0.6 * attempt.jitter;
  let balance = balanceCost();
  for (let round = 0; round < 30 && balance > BALANCED; round++) {
    let best: { s: Slot; c: Candidate; score: number; real: number } | null = null;
    for (const s of slots) {
      const was = days[s.day]!.meals[s.index]!.recipeId;
      for (const c of pools.get(s.mealType)!) {
        if (key(c) === was || !allowedIn(c, s, days, true)) continue;
        days[s.day]!.meals[s.index]!.recipeId = key(c);
        const real = balanceCost();
        const score = real + balanceNoise(c, s);
        // Only a real improvement counts; the noise just picks between them.
        if (real < balance - 0.05 && score < (best?.score ?? Infinity) && proteinAverage() >= keepProtein - 0.001 && meatDays() >= keepMeatDays) {
          best = { s, c, score, real };
        }
      }
      days[s.day]!.meals[s.index]!.recipeId = was;
    }
    if (!best) break;
    days[best.s.day]!.meals[best.s.index]!.recipeId = key(best.c);
    balance = best.real;
  }

  // 3. Final plan with readable ids, checked exactly like an AI menu.
  const draft = draftOf(days);
  const rename = new Map<string, string>();
  for (const r of draft.recipes) {
    const lib = r.id.split(":")[1]!;
    rename.set(r.id, draft.recipes.some((o) => o !== r && o.id.split(":")[1] === lib) ? `${lib}-${r.mealType}` : lib);
  }
  const plan: PlanDraft = {
    recipes: draft.recipes.map((r) => ({ ...r, id: rename.get(r.id)! })),
    days: draft.days.map((d) => ({ day: d.day, meals: d.meals.map((m) => ({ mealType: m.mealType, recipeId: rename.get(m.recipeId)! })) })),
    notes: [prefs.locale === "bg" ? "Менюто е съставено от рецептите на КоШиЯм." : "This menu was put together from the КоШиЯм recipe library.",
      ...little.notes],
    ...(little.menus.length ? { little: little.menus } : {}),
  };
  const littleProblems = littleMenuProblems(plan.little, ingredients, prefs);
  if (littleProblems.length) return { ok: false, reason: "unsafe", problems: littleProblems };
  const chosenGroups = new Map<string, number>();
  let lowVegDays = 0, lowProduceDays = 0, unknownNutrition = false;
  for (const day of days) {
    let veg = 0, produce = 0;
    for (const meal of day.meals) {
      const p = profile.get(meal.recipeId)!;
      veg += p.veg;
      produce += p.nutrition.produceG;
      if (!p.nutrition.macros || p.nutrition.kcal === null) unknownNutrition = true;
      if (isMain(meal.mealType)) chosenGroups.set(p.family, (chosenGroups.get(p.family) ?? 0) + 1);
    }
    if (veg < dailyVegGoal) lowVegDays++;
    if (prefs.mealsPerDay >= 3 && produce < ADULT_PRODUCE_GOAL_G) lowProduceDays++;
  }
  if (lowVegDays || [...chosenGroups.values()].some((count) => count > familyLimit)) {
    plan.notes.push(prefs.locale === "bg"
      ? "С тези предпочитания и хранителни ограничения не постигнахме всички цели за разнообразие и зеленчуци."
      : "With these preferences and dietary restrictions, not all variety and vegetable goals were met.");
  }
  if (lowProduceDays) plan.notes.push(prefs.locale === "bg"
    ? `${lowProduceDays} дни са под ориентировъчната цел от 400 g плодове и зеленчуци за възрастен. Предпочитанията и ограниченията може да стесняват избора.`
    : `${lowProduceDays} days fall below the general adult reference of 400 g fruit and vegetables. Your preferences and restrictions may narrow the choices.`);
  if (unknownNutrition) plan.notes.push(prefs.locale === "bg"
    ? "Част от хранителните данни липсват. Не може да се потвърди пълен хранителен баланс."
    : "Some nutrition data is missing. Complete nutritional balance cannot be verified.");
  const eggCount = days.reduce((n, d) => n + d.meals.reduce((s, m) => s + profile.get(m.recipeId)!.eggs, 0), 0);
  if (eggCount > MAX_EGGS_PER_WEEK * prefs.days / 7 + 0.01) plan.notes.push(prefs.locale === "bg"
    ? "Яйцата се повтарят често в този ограничен избор. По-гъвкави предпочитания могат да подобрят разнообразието; това е цел за разнообразие, не медицинска граница."
    : "Eggs recur often in this restricted selection. More flexible preferences may improve variety; this is a variety goal, not a medical limit.");
  if (proteinTarget) {
    const perDay = days.map((d) => d.meals.reduce((sum, m) => sum + byId.get(m.recipeId)!.protein, 0));
    const average = Math.round(perDay.reduce((x, y) => x + y, 0) / perDay.length);
    if (average < proteinTarget) {
      plan.notes.push(prefs.locale === "bg"
        ? `Менюто дава средно ${average} g протеин на възрастен на ден (целта е ${Math.round(proteinTarget)} g). С тези предпочитания не намерихме ястия с повече протеин.`
        : `The menu gives ${average} g of protein per adult a day on average (the target is ${Math.round(proteinTarget)} g). With these preferences we found no dishes with more protein.`);
    }
  }
  const safety = validatePlanSafety(plan, ingredients, inp.allowedIds, prefs);
  if (safety.length) return { ok: false, reason: "unsafe", problems: safety.map((v) => `${v.recipeId}: ${v.detail}`) };
  // The strict attempts must also deliver the variety they promise: no dish on two days running, none more than twice.
  const varietyProblems = [...eggQuantityProblems(plan, portions), ...(attempt.strictNeighbours ? menuVarietyProblems(plan) : [])];
  if (varietyProblems.length) return { ok: false, reason: "unsafe", problems: varietyProblems, retryable: true };
  // More of one vegetable than a household gets through: another choice of dishes can avoid it, so try again.
  const produceProblems = excessiveProduceProblems(plan, portions);
  if (produceProblems.length) return { ok: false, reason: "unsafe", problems: produceProblems, retryable: true };
  const list = buildIngredientList(plan, ingredients, portions, startDate);
  if (list.late.length) {
    return { ok: false, reason: "unsafe", problems: list.late.map((l) => `${l.ingredientId} is used on day ${l.day + 1} but spoils by ${l.cookBy}`) };
  }
  const hardNutritionProblems = nutritionFeedback(plan, prefs, ingredients, true);
  if (hardNutritionProblems.length) return { ok: false, reason: "unsafe", problems: hardNutritionProblems, retryable: true };
  if (nutritionFeedback(plan, prefs, ingredients).length) plan.notes.push(nutritionShortfallNote(prefs));
  plan.notes.push(...planningAdvice(prefs));
  return { ok: true, plan, list };
}

export interface LibrarySwapInputs extends LibraryInputs {
  plan: PlanDraft;
  day: number;
  mealIndex: number;
  reason: SwapReason;
  existing: ExistingLine[];
  portions: number;
  /** Dishes the household already turned down for this meal in earlier swaps: they are not offered again. */
  rejectedNames?: string[];
  /** Decides between equally good dishes, so a second swap of the same meal can land on another one. */
  variationSeed?: string;
}

export type LibrarySwap =
  | { ok: true; recipe: Recipe; next: PlanDraft; reconciled: Reconciled }
  | { ok: false; problems: string[] };

/** How much the seed may move a dish in the ranking: less than a favourite food or a repeated dish weighs. */
const SWAP_JITTER = 0.2;

/**
 * A replacement for one meal from the library: safe for the household, cookable on that day, honouring the reason
 * for the swap and not a dish already turned down for this meal. Among the recipes that pass, a dish with a
 * favourite food comes first, and one that is already in the week or repeats the rejected dish's protein comes last.
 */
export function librarySwap(inp: LibrarySwapInputs): LibrarySwap {
  const { prefs, plan, day, mealIndex, ingredients } = inp;
  const slot = plan.days.find((d) => d.day === day)?.meals[mealIndex];
  const rejected = slot && plan.recipes.find((r) => r.id === slot.recipeId);
  if (!slot || !rejected) return { ok: false, problems: ["That meal does not exist in this menu"] };
  const lower = (name: string) => name.trim().toLowerCase();
  const nameOf = (id: string) => { const recipe = plan.recipes.find((r) => r.id === id); return recipe ? lower(recipe.name) : undefined; };
  const sameDay = new Set((plan.days.find((d) => d.day === day)?.meals ?? []).filter((_, i) => i !== mealIndex).map((m) => nameOf(m.recipeId)));
  const inWeek = new Set(plan.days.flatMap((d) => d.meals.map((m) => nameOf(m.recipeId))));
  const turnedDown = new Set((inp.rejectedNames ?? []).map(lower));
  const rejectedProtein = ALL_RECIPES.find((l) => lower(l.name[prefs.locale]) === lower(rejected.name))?.protein;
  const seed = hash(`${inp.startDate}|${day}|${mealIndex}|${inp.variationSeed ?? ""}`);
  const problems: string[] = [];
  let best: { score: number; recipe: Recipe; next: PlanDraft; reconciled: Reconciled } | null = null;
  for (const c of candidates(inp, slot.mealType)) {
    const name = lower(c.recipe.name);
    if (!c.fitsDay(day) || sameDay.has(name) || turnedDown.has(name)) continue;
    const id = plan.recipes.some((r) => r.id === c.lib.id) ? freshRecipeId(plan, c.lib.id) : c.lib.id;
    const recipe: Recipe = { ...c.recipe, id };
    const next = applySwap(plan, day, mealIndex, recipe);
    const safety = validatePlanSafety({ recipes: [recipe], days: [], notes: [] }, ingredients, inp.allowedIds, prefs);
    const reconciled = reconcileList(plan, next, inp.existing, ingredients, inp.portions, inp.startDate);
    const used = new Set([...recipe.ingredients, ...(recipe.addOns ?? []).flatMap((a) => a.ingredients)].map((x) => x.ingredientId));
    const failed = [
      ...nutritionFeedback(next, { ...prefs, mealsPerDay: Math.max(...next.days.map((d) => d.meals.length)) }, ingredients, true),
      ...eggQuantityProblems(next, inp.portions),
      ...safety.map((v) => `${recipe.name}: ${v.detail}`),
      ...reconciled.late.filter((l) => used.has(l.ingredientId)).map((l) => `${recipe.name}: ${l.ingredientId} would spoil first`),
      ...reasonProblems(inp.reason, rejected, recipe),
    ];
    if (failed.length) {
      problems.push(...failed);
      continue;
    }
    const score = (inWeek.has(name) ? 0.5 : 0) - (c.hasFavorite ? FAVORITE_BONUS : 0) +
      (inp.reason === "dislike_taste" && rejectedProtein && c.lib.protein === rejectedProtein ? 0.3 : 0) +
      ((hash(`${seed}|${c.lib.id}`) % 1000) / 1000) * SWAP_JITTER;
    if (!best || score < best.score) best = { score, recipe, next, reconciled };
  }
  return best ? { ok: true, recipe: best.recipe, next: best.next, reconciled: best.reconciled } : { ok: false, problems };
}

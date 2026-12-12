/**
 * The separate menu of the household's babies (6-11 months) and toddlers (1-2 years), built by code from
 * littleRecipes.ts. It sits next to the family menu: its own recipes, sized per child, bought on the same shopping
 * list and inside the same budget. Children under six months get nothing planned (milk only), children from three
 * eat the family dishes in a child's portion (domain/household.ts).
 *
 * Everything the family menu is held to applies here too: allergies and exclusions, the stores' offers, freshness
 * (fresh meat and fish only on the days they keep for), and the same final safety validation.
 */
import { excludedFoodInText } from "../domain/foodExclusions.js";
import { addDays, chooseOffer, offersForShoppingDate, toBaseQuantity, type UnitPrice } from "../domain/grocery.js";
import { childProfiles } from "../domain/household.js";
import { effectiveAllergies, exclusionReason, findAllergenWords, validatePlanSafety } from "../domain/safety.js";
import type { Diet, DietGroup, Ingredient, LittleMenu, MealType, Offer, PlanDay, Preferences, Recipe } from "../domain/types.js";
import { BABY_FORBIDDEN, LITTLE_FORBIDDEN, LITTLE_RECIPES, type LittleRecipe } from "./littleRecipes.js";
import { OPTIONAL, SUBSTITUTES } from "./recipes.js";

export interface LittleInputs {
  prefs: Preferences;
  startDate: string;
  ingredients: Map<string, Ingredient>;
  offersByIngredient: Map<string, Offer[]>;
  prices: Map<string, UnitPrice>;
}

export interface LittleGroup { stage: "baby" | "toddler"; children: number; fromMonths: number }

/** Babies and toddlers of this household, one group per stage, limited to what suits the youngest in it. */
export function littleGroups(prefs: Preferences): LittleGroup[] {
  const groups: LittleGroup[] = [];
  for (const stage of ["baby", "toddler"] as const) {
    const members = childProfiles(prefs).filter((c) => c.stage === stage);
    if (members.length) groups.push({ stage, children: members.length, fromMonths: Math.min(...members.map((c) => c.ageInMonths)) });
  }
  return groups;
}

/** Children under six months: fed with milk only, nothing is planned or bought for them. */
export function milkOnlyChildren(prefs: Preferences): number {
  return childProfiles(prefs).filter((c) => c.stage === "milk_only").length;
}

/**
 * Meals a small child's menu covers, by age (WHO: 2-3 meals a day at 6-8 months, 3-4 at 9-11 months, 3-4 meals and
 * 1-2 snacks from one year). It does not follow the adults' choice of meals a day.
 */
export function littleMealTypes(group: Pick<LittleGroup, "stage" | "fromMonths">): MealType[] {
  if (group.stage === "toddler") return ["breakfast", "lunch", "snack", "dinner"];
  return group.fromMonths >= 9 ? ["breakfast", "lunch", "dinner"] : ["breakfast", "lunch"];
}

/**
 * The household's rules as they apply to its small children: allergies, exclusions and ethical or religious diets
 * stay; adult regimes (keto, low-carb, high-protein, a low-sugar week, what the older children dislike) do not.
 */
export function littlePrefs(prefs: Preferences): Preferences {
  return { ...prefs, diet: ADULT_REGIMES.has(prefs.diet) ? "omnivore" : prefs.diet, dietGroups: [], allergies: effectiveAllergies(prefs),
    childDislikes: [], menuStyle: "balanced", allowTofu: false };
}

const ADULT_REGIMES: ReadonlySet<Diet> = new Set(["keto", "low_carb", "high_protein"]);

/** A diet group that may hold a child under three (ages not given count, so a group's diet is never lost). */
function feedsLittleOnes(group: DietGroup): boolean {
  if (group.children <= 0) return false;
  const ages = (group.childrenAges ?? []).slice(0, group.children);
  return ages.length < group.children || ages.some((age) => age < 3);
}

/**
 * Every rule set a small child's menu must pass. One menu feeds all the household's babies (or toddlers), so besides
 * the household's own rules ([littlePrefs]) it keeps the diet of each group a small child may eat with: a toddler in
 * the vegetarian or halal group of an omnivore household gets no meat, or no pork. Adult regimes stay out.
 */
export function littleRuleSets(prefs: Preferences): Preferences[] {
  const base = littlePrefs(prefs);
  const diets = new Set((prefs.dietGroups ?? []).filter((g) => !ADULT_REGIMES.has(g.diet) && feedsLittleOnes(g)).map((g) => g.diet));
  diets.delete(base.diet);
  return [base, ...[...diets].map((diet) => ({ ...base, diet }))];
}

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

interface LittleCandidate { lib: LittleRecipe; recipe: Recipe; fitsDay: (day: number) => boolean }

function forbidden(lib: Pick<LittleRecipe, "stage">, id: string): boolean {
  return LITTLE_FORBIDDEN.has(id) || (lib.stage === "baby" && BABY_FORBIDDEN.has(id));
}

function candidatesFor(group: LittleGroup, inp: LittleInputs): LittleCandidate[] {
  const rules = littleRuleSets(inp.prefs);
  const strict = rules[0]!;
  const { ingredients, prices } = inp;
  const totalDays = inp.prefs.days;
  const excludedFood = excludedFoodInText(strict, ingredients);
  const out: LittleCandidate[] = [];
  for (const lib of LITTLE_RECIPES) {
    if (lib.stage !== group.stage || lib.fromMonths > group.fromMonths) continue;
    const safe = (id: string) => {
      const ing = ingredients.get(id);
      return !!ing && !forbidden(lib, id) && rules.every((r) => exclusionReason(ing, r) === null);
    };
    const usable = (id: string) => safe(id) && prices.has(id);
    const items: Recipe["ingredients"] = [];
    let ok = true;
    for (const [id, quantityPerPortion, unit] of lib.ingredients) {
      const use = usable(id) ? id : (SUBSTITUTES[id] ?? []).find(usable);
      if (use) items.push({ ingredientId: use, quantityPerPortion, unit });
      // The oil of a puree may come from the household's kitchen when no chosen store prices it.
      else if (!(OPTIONAL.has(id) && safe(id) && !prices.has(id))) { ok = false; break; }
    }
    if (!ok || !items.length) continue;
    const text = [lib.name[strict.locale], ...lib.steps[strict.locale]].join(" \n ");
    if (excludedFood(text) || findAllergenWords(text, strict.allergies).length) continue;
    const used = items.map((x) => ingredients.get(x.ingredientId)!);
    const keepsDays = Math.min(...used.map((i) => (i.perishability === "stable" || i.shelfLifeDays >= totalDays + 2 ? Infinity : i.shelfLifeDays)));
    const kcal = Math.round(items.reduce((s, x) => s + toBaseQuantity(x.quantityPerPortion, x.unit) * (ingredients.get(x.ingredientId)?.kcalPerUnit ?? 0), 0));
    const available = new Map<number, boolean>();
    out.push({
      lib,
      recipe: { id: lib.id, name: lib.name[strict.locale], mealType: lib.meals[0]!, ingredients: items, steps: lib.steps[strict.locale],
        prepMinutes: lib.prepMinutes, kcalPerPortion: kcal, difficulty: "novice", cuisine: "bulgarian" },
      fitsDay: (day) => {
        if (day % 7 > keepsDays - 1) return false;
        const trip = Math.floor(day / 7);
        if (!available.has(trip)) {
          const date = addDays(inp.startDate, trip * 7);
          available.set(trip, used.every((i) => prices.get(i.id)?.atHome ||
            chooseOffer(1, offersForShoppingDate(inp.offersByIngredient.get(i.id) ?? [], date), inp.prefs.avoidLowQuality, i.baseUnit) !== null));
        }
        return available.get(trip)!;
      },
    });
  }
  return out;
}

const NOTES = {
  baby: {
    bg: "Бебешкото меню (6–11 месеца) е ориентировъчно и не замества съвета на педиатъра. Кърмата или адаптираното мляко остават основната храна до 1 година. Въвеждайте всяка нова храна поотделно, в малко количество, и изчакайте 2–3 дни. Без сол, захар и мед. Количествата са за едно дете и са приблизителни.",
    en: "The baby menu (6–11 months) is a general guide and does not replace your paediatrician's advice. Breast milk or formula stays the main food until 1 year. Introduce each new food on its own, in a small amount, and wait 2–3 days. No salt, sugar or honey. Quantities are per child and approximate.",
  },
  toddler: {
    bg: "Менюто за малки деца (1–2 години) е ориентировъчно и не замества съвета на педиатъра. Сервирайте на малки меки парчета; не давайте цели ядки, цели зърна грозде и твърди парчета заради риск от задавяне. Без добавена захар, с възможно най-малко сол. Количествата са за едно дете и са приблизителни.",
    en: "The toddler menu (1–2 years) is a general guide and does not replace your paediatrician's advice. Serve in small soft pieces; no whole nuts, whole grapes or hard pieces because of the choking risk. No added sugar and as little salt as possible. Quantities are per child and approximate.",
  },
  allergy: {
    bg: "При дете с алергия или съмнение за алергия въвеждайте нови храни само по указание на лекар.",
    en: "For a child with an allergy or a suspected allergy, introduce new foods only as your doctor advises.",
  },
} as const;

export interface LittleResult { menus: LittleMenu[]; notes: string[] }

/**
 * Build the menus. Deterministic for the same inputs and seed. A slot no suitable recipe can fill (very restricted
 * stores or allergies) is left out and said so in the menu's notes; nothing unsuitable is ever put in its place.
 */
export function littleMenus(inp: LittleInputs, seed = ""): LittleResult {
  const { prefs } = inp;
  const bg = prefs.locale === "bg";
  const notes: string[] = [];
  const milkOnly = milkOnlyChildren(prefs);
  if (milkOnly) notes.push(bg
    ? "За бебетата под 6 месеца не планираме храна: те се хранят само с кърма или адаптирано мляко."
    : "Nothing is planned for babies under 6 months: they are fed with breast milk or formula only.");
  const menus: LittleMenu[] = [];
  for (const group of littleGroups(prefs)) {
    const pool = candidatesFor(group, inp);
    const types = littleMealTypes(group);
    const uses = new Map<string, number>();
    const days: PlanDay[] = [];
    const used = new Map<string, Recipe>();
    let gaps = 0;
    for (let day = 0; day < prefs.days; day++) {
      const meals: PlanDay["meals"] = [];
      const yesterday = new Set((days[day - 1]?.meals ?? []).map((m) => m.recipeId));
      for (const [index, mealType] of types.entries()) {
        const today = new Set(meals.map((m) => m.recipeId));
        const fits = pool.filter((c) => c.lib.meals.includes(mealType) && c.fitsDay(day));
        const options = fits.filter((c) => !today.has(c.lib.id));
        const firstOf = (c: LittleCandidate) => c.recipe.ingredients[0]?.ingredientId;
        const sameDayMain = new Set(meals.map((m) => used.get(m.recipeId)?.ingredients[0]?.ingredientId));
        let best: { c: LittleCandidate; score: number } | null = null;
        for (const c of options) {
          const score = (uses.get(c.lib.id) ?? 0) * 3 + (yesterday.has(c.lib.id) ? 2 : 0) + (sameDayMain.has(firstOf(c)) ? 1 : 0) +
            (hash(`${seed}|${inp.startDate}|${group.stage}|${c.lib.id}|${day}|${index}`) % 1000) / 1000;
          if (!best || score < best.score) best = { c, score };
        }
        if (!best) { gaps++; continue; }
        meals.push({ mealType, recipeId: best.c.lib.id });
        uses.set(best.c.lib.id, (uses.get(best.c.lib.id) ?? 0) + 1);
        used.set(best.c.lib.id, best.c.recipe);
      }
      days.push({ day, meals });
    }
    const menuNotes: string[] = [NOTES[group.stage][bg ? "bg" : "en"]];
    if (effectiveAllergies(prefs).length) menuNotes.push(NOTES.allergy[bg ? "bg" : "en"]);
    if (gaps) menuNotes.push(bg
      ? `За ${gaps} хранения няма подходяща рецепта при избраните магазини и ограничения; те са оставени празни.`
      : `${gaps} meals have no suitable recipe with the chosen stores and restrictions; they are left empty.`);
    menus.push({ stage: group.stage, children: group.children, fromMonths: group.fromMonths, recipes: [...used.values()], days, notes: menuNotes });
  }
  return { menus, notes };
}

/**
 * The last check before a plan with small children's menus is used or saved. Returns every problem found; an empty
 * list is the only acceptable outcome.
 */
export function littleMenuProblems(menus: LittleMenu[] | undefined, ingredients: Map<string, Ingredient>, prefs: Preferences): string[] {
  const problems: string[] = [];
  if (!menus?.length) return problems;
  const rules = littleRuleSets(prefs);
  const groups = new Map(littleGroups(prefs).map((g) => [g.stage, g]));
  const library = new Map(LITTLE_RECIPES.map((r) => [r.id, r]));
  for (const menu of menus) {
    const group = groups.get(menu.stage);
    if (!group) { problems.push(`A ${menu.stage} menu, but the household has no child of that age.`); continue; }
    if (!Number.isInteger(menu.children) || menu.children <= 0 || menu.children > group.children)
      problems.push(`The ${menu.stage} menu is sized for ${menu.children} children; the household has ${group.children}.`);
    if (menu.fromMonths < group.fromMonths) problems.push(`The ${menu.stage} menu assumes an older child than the youngest one.`);
    for (const recipe of menu.recipes) {
      const lib = library.get(recipe.id);
      if (!lib || lib.stage !== menu.stage) { problems.push(`${recipe.id} is not a ${menu.stage} recipe.`); continue; }
      if (lib.fromMonths > group.fromMonths) problems.push(`${recipe.id} is for children from ${lib.fromMonths} months.`);
      for (const item of recipe.ingredients) {
        if (forbidden(lib, item.ingredientId)) problems.push(`${recipe.id} uses ${item.ingredientId}, which is not for this age.`);
      }
    }
    const known = new Set(ingredients.keys());
    const found = rules.flatMap((r) => validatePlanSafety({ recipes: menu.recipes, days: menu.days, notes: [] }, ingredients, known, r));
    problems.push(...new Set(found.map((v) => `${v.recipeId}: ${v.detail}`)));
    const allowed = new Set(littleMealTypes(group));
    for (const day of menu.days) for (const meal of day.meals) {
      if (!allowed.has(meal.mealType)) problems.push(`Day ${day.day + 1} of the ${menu.stage} menu has a ${meal.mealType}, which this age does not get.`);
    }
  }
  return problems;
}

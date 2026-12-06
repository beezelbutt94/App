/**
 * The absolute safety net. AI output is probabilistic; allergies are not. Everything here is
 * deterministic and runs on the FINAL plan, after the AI agents. A plan with any violation is
 * rejected and regenerated; it is never shown to the user.
 */
import { dietPortions, householdDiets, youngestChildAge } from "./household.js";
import { STRICT_CARB_IDS } from "../board/guards.js";
import { excludedFoodInText, userExcludesIngredient } from "./foodExclusions.js";
import type { Diet, Ingredient, PlanDraft, Preferences } from "./types.js";

/** Words that betray an allergen in free text (recipe names and steps), Bulgarian and English. */
export const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  gluten: ["брашно", "хляб", "паста", "спагети", "макарони", "булгур", "овес", "овесени", "пшени", "ечемик", "ръж",
    "грис", "кус-кус", "кускус", "кори", "галет", "тесто", "питк", "палачинк", "мекиц", "баниц", "фиде", "юфка", "сухар",
    "бисквит", "кекс", "пене", "фусили", "талятели", "лазаня", "flour", "bread", "pasta", "spaghetti", "macaroni", "noodle",
    "penne", "fusilli", "lasagn", "dough", "pastry", "pita", "tortilla", "pancake", "crumb", "biscuit", "cake", "wheat",
    "barley", "rye", "oats", "bulgur", "couscous", "semolina"],
  crustaceans: ["скарид", "рак", "раци", "омар", "лангуст", "shrimp", "prawn", "crab", "lobster"],
  eggs: ["яйц", "яйчн", "майонез", "омлет", "egg", "mayonnaise", "omelet", "meringue"],
  fish: ["риба", "рибн", "скумри", "хек", "сьомг", "риба тон", "аншоа", "сардин", "цаца", "fish", "mackerel", "hake",
    "salmon", "tuna", "anchov", "sardine"],
  peanuts: ["фъстъчено масло", "фъстъци", "фъстък", "peanut"],
  soy: ["соя", "соев", "тофу", "едамаме", "soy", "tofu", "edamame"],
  milk: ["мляко", "млечн", "сирене", "кашкавал", "краве масло", "сметана", "извара", "йогурт", "моцарела", "пармезан",
    "milk", "cheese", "butter", "cream", "yogurt", "yoghurt", "dairy", "mozzarella", "parmesan"],
  nuts: ["орех", "бадем", "лешник", "кашу", "шам фъстък", "пекан", "макадамия", "walnut", "almond", "hazelnut",
    "cashew", "pistachio", "pecan", "macadamia"],
  celery: ["целина", "celery", "celeriac"],
  mustard: ["синап", "горчица", "mustard"],
  sesame: ["сусам", "тахан", "sesame", "tahini"],
  sulphites: ["вино", "сушени кайсии", "wine", "sulphite", "sulfite"],
  lupin: ["лупина", "lupin"],
  molluscs: ["миди", "калмар", "октопод", "сепия", "охлюв", "mussel", "squid", "octopus", "clam", "oyster", "snail"],
};

// Product names, catalogue IDs and cooking instructions can use different names for tofu.
const tofuName = /(?<!\p{L})(?:tofu|тофу(?:то)?|(?:(?:soy(?:a|bean)?|bean)[\s_-]*curd|soya?[\s_-]+cheese)|соево[\s_-]+сирене)(?!\p{L})/iu;
export function excludesTofu(text: string, prefs: Pick<Preferences, "allowTofu" | "excludedIngredients">): boolean {
  return tofuName.test(text) && (prefs.allowTofu !== true || prefs.excludedIngredients.some(x => tofuName.test(x)));
}

const KETO_EXCLUDED = new Set(["sugar", "bread_white", "bread_wholegrain", "pasta", "rice", "flour", "filo_pastry", "potatoes",
  "bulgur", "oats", "honey", "bananas", "dry_beans", "lentils", "chickpeas", "fresh_yeast", "dry_yeast"]);
const LOW_CARB_EXCLUDED = STRICT_CARB_IDS;
/** Added sugars: left out of every recipe when the household asks for a low-sugar week. */
export const LOW_SUGAR_EXCLUDED = new Set(["sugar", "honey"]);

export type ViolationKind = "unknown_ingredient" | "allergen" | "diet" | "allergen_text" | "excluded" | "unit" | "quantity";

export interface Violation {
  kind: ViolationKind;
  recipeId: string;
  detail: string;
}

/**
 * Why an ingredient may not go into a shared dish for this household, or null if it may. In a mixed-diet
 * household the shared dish must suit every diet at the table (see [addOnExclusionReason] for add-ons).
 */
export function exclusionReason(ing: Ingredient, prefs: Preferences): string | null {
  if (prefs.allergies.length && prefs.pantry?.includes(ing.id)) return "allergen:unverified_pantry_label";
  const allergen = ing.allergens.find((a) => prefs.allergies.includes(a));
  if (allergen) return `allergen:${allergen}`;
  // These new commodities have intrinsic allergen data but no verified pack-level clearance.
  if (prefs.allergies.length && (ing.id === "filo_pastry" || ing.id === "cinnamon")) return "allergen:unverified_retail_label";
  for (const diet of householdDiets(prefs)) {
    const dietReason = dietExclusion(ing, diet);
    if (dietReason) return dietReason;
  }
  if (userExcludesIngredient(ing, prefs.excludedIngredients)) return "excluded_by_user";
  // What the children (3+) do not eat stays out of the shared dishes, like any other exclusion.
  if (prefs.childDislikes?.includes(ing.id)) return "excluded_by_child";
  // A low-sugar week has no added sugar or honey at all; fruit and dairy keep their own.
  if (prefs.menuStyle === "low_sugar" && LOW_SUGAR_EXCLUDED.has(ing.id)) return "style:low_sugar";
  // Every household must explicitly opt in to tofu, regardless of diet.
  if ([ing.id, ing.nameBg, ing.nameEn, ...(ing.aliases ?? [])].some(name => excludesTofu(name, prefs))) return "excluded_by_default";
  const youngest = youngestChildAge(prefs);
  if (youngest !== null && youngest < 1 && ing.id === "honey") return "child_safety:honey_under_1";
  if (youngest !== null && youngest < 5 && ing.id === "walnuts") return "child_safety:whole_nuts_under_5";
  return null;
}

/** Why an ingredient may not go into an add-on for one diet group (allergies and exclusions stay household-wide). */
export function addOnExclusionReason(ing: Ingredient, prefs: Preferences, diet: Diet): string | null {
  return exclusionReason(ing, { ...prefs, diet, dietGroups: [] });
}

/** Diets at this table that may eat the ingredient (empty: nobody may). */
export function dietsAllowing(ing: Ingredient, prefs: Preferences): Diet[] {
  return householdDiets(prefs).filter((diet) => addOnExclusionReason(ing, prefs, diet) === null);
}

function dietExclusion(ing: Ingredient, diet: Diet): string | null {
  switch (diet) {
    case "vegan":
      return ing.isAnimal || ing.id === "honey" ? "diet:vegan" : null;
    case "vegetarian":
      return ing.isMeat || ing.isFish ? "diet:vegetarian" : null;
    case "pescatarian":
      return ing.isMeat ? "diet:pescatarian" : null;
    case "halal":
      return ing.isPork ? "diet:halal" : null;
    case "gluten_free":
      return ing.allergens.includes("gluten") ? "diet:gluten_free" : null;
    case "keto":
      return KETO_EXCLUDED.has(ing.id) ? "diet:keto" : null;
    case "low_carb":
      return LOW_CARB_EXCLUDED.has(ing.id) ? "diet:low_carb" : null;
    default:
      return null;
  }
}

/** Gluten-free diets are enforced exactly like a gluten allergy. */
export function effectiveAllergies(prefs: Preferences): string[] {
  const set = new Set(prefs.allergies);
  if (householdDiets(prefs).includes("gluten_free")) set.add("gluten");
  return [...set];
}

const wordStart = (word: string) =>
  new RegExp(`(?<!\\p{L})${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u");
const KEYWORD_PATTERNS: Record<string, { word: string; re: RegExp }[]> = Object.fromEntries(
  Object.entries(ALLERGEN_KEYWORDS).map(([a, words]) => [a, words.map((w) => ({ word: w, re: wordStart(w) }))]),
);

/** Allergen keywords found at the start of a word ("рак" matches "раци", not "крака"). */
export function findAllergenWords(text: string, allergies: string[]): { allergen: string; word: string }[] {
  const lowered = text.toLowerCase();
  const hits: { allergen: string; word: string }[] = [];
  for (const allergen of allergies) {
    for (const { word, re } of KEYWORD_PATTERNS[allergen] ?? []) {
      if (re.test(lowered)) hits.push({ allergen, word });
    }
  }
  return hits;
}

/** No density or piece-weight conversion exists in grocery math. Accept only the exact input unit. */
const UNIT_FOR_BASE = { kg: "g", l: "ml", pc: "pc" } as const;

/**
 * Validate a draft plan against the household's constraints. Returns every violation found;
 * an empty list is the only acceptable outcome.
 */
export function validatePlanSafety(
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
  allowedIds: Set<string>,
  prefs: Preferences,
): Violation[] {
  const violations: Violation[] = [];
  const allergies = effectiveAllergies(prefs);
  const strictPrefs = { ...prefs, allergies };
  const excludedFood = excludedFoodInText(prefs, ingredients);
  const recipeIds = new Set(plan.recipes.map((r) => r.id));

  for (const recipe of plan.recipes) {
    for (const item of [...recipe.ingredients, ...(recipe.addOns ?? []).flatMap((a) => a.ingredients)]) {
      if (!Number.isFinite(item.quantityPerPortion) || item.quantityPerPortion <= 0 ||
        item.quantityPerPortion > (item.unit === "pc" ? 24 : 5000))
        violations.push({kind: "quantity", recipeId: recipe.id, detail: `${item.ingredientId} has an invalid per-portion quantity`});
    }
    for (const item of recipe.ingredients) {
      const ing = ingredients.get(item.ingredientId);
      if (!ing || !allowedIds.has(item.ingredientId)) {
        violations.push({ kind: "unknown_ingredient", recipeId: recipe.id,
          detail: `"${item.ingredientId}" is not in the allowed ingredient list` });
        continue;
      }
      const reason = exclusionReason(ing, strictPrefs);
      if (reason) {
        violations.push({ kind: reason.startsWith("allergen") ? "allergen" : reason.startsWith("diet") ? "diet" : "excluded",
          recipeId: recipe.id, detail: `${ing.id} (${reason})` });
      }
      const expectedUnit = UNIT_FOR_BASE[ing.baseUnit];
      const compatible = item.unit === expectedUnit;
      if (!compatible) {
        violations.push({ kind: "unit", recipeId: recipe.id,
          detail: `${ing.id} must be measured in ${expectedUnit}, got ${item.unit}` });
      }
    }
    const portionsByDiet = new Map(dietPortions(prefs).map(({ diet, portions }) => [diet, portions]));
    const diets = new Set(householdDiets(prefs));
    for (const addOn of recipe.addOns ?? []) {
      if (!diets.has(addOn.diet)) {
        violations.push({ kind: "diet", recipeId: recipe.id, detail: `add-on for "${addOn.diet}", but nobody here eats that diet` });
        continue;
      }
      const groupPortions = portionsByDiet.get(addOn.diet) ?? 0;
      if (!Number.isFinite(addOn.portions) || addOn.portions <= 0 || addOn.portions > groupPortions + 0.0001) {
        violations.push({ kind: "quantity", recipeId: recipe.id,
          detail: `add-on for ${addOn.diet} requests ${addOn.portions} portions; group maximum is ${groupPortions}` });
      }
      for (const item of addOn.ingredients) {
        const ing = ingredients.get(item.ingredientId);
        if (!ing || !allowedIds.has(item.ingredientId)) {
          violations.push({ kind: "unknown_ingredient", recipeId: recipe.id,
            detail: `add-on "${item.ingredientId}" is not in the allowed ingredient list` });
          continue;
        }
        // Add-ons must obey the same ingredient units as the shared dish. Otherwise "2 potatoes"
        // (pc) could be billed as 2 kg by the grocery calculator.
        const expectedUnit = UNIT_FOR_BASE[ing.baseUnit];
        const compatible = item.unit === expectedUnit;
        if (!compatible) {
          violations.push({ kind: "unit", recipeId: recipe.id,
            detail: `add-on ${ing.id} must be measured in ${expectedUnit}, got ${item.unit}` });
        }
        const reason = addOnExclusionReason(ing, strictPrefs, addOn.diet);
        if (reason) {
          violations.push({ kind: reason.startsWith("allergen") ? "allergen" : reason.startsWith("diet") ? "diet" : "excluded",
            recipeId: recipe.id, detail: `${ing.id} in the ${addOn.diet} add-on (${reason})` });
        }
      }
    }
    const text = [recipe.name, ...recipe.steps, ...(recipe.addOns ?? []).map((a) => a.note)].join(" \n ");
    if (excludesTofu(text, prefs)) violations.push({ kind: "excluded", recipeId: recipe.id, detail: "Recipe text includes excluded tofu" });
    const unwanted = excludedFood(text);
    if (unwanted) violations.push({ kind: "excluded", recipeId: recipe.id, detail: `recipe text mentions excluded food "${unwanted}"` });
    for (const hit of findAllergenWords(text, allergies)) {
      violations.push({ kind: "allergen_text", recipeId: recipe.id,
        detail: `text mentions "${hit.word}" (${hit.allergen})` });
    }
  }
  for (const day of plan.days) {
    for (const meal of day.meals) {
      if (!recipeIds.has(meal.recipeId)) {
        violations.push({ kind: "unknown_ingredient", recipeId: meal.recipeId,
          detail: `day ${day.day + 1} references a recipe that does not exist` });
      }
    }
  }
  return violations;
}

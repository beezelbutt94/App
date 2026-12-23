/**
 * The absolute safety net. AI output is probabilistic; allergies are not. Everything here is
 * deterministic and runs on the FINAL plan, after the AI agents. A plan with any violation is
 * rejected and regenerated; it is never shown to the user.
 */
import { dietPortions, householdDiets, youngestChildAge } from "./household.js";
import { STRICT_CARB_IDS } from "../board/guards.js";
import { excludedFoodInText, userExcludesIngredient } from "./foodExclusions.js";
import type { Diet, Ingredient, PlanDraft, Preferences } from "./types.js";

/**
 * Words that betray an allergen in free text (recipe names and steps, the model's tips), Bulgarian and English.
 * A word matches at the start of a word; one ending in "#" only as a whole word ("cod", not "code").
 */
export const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  gluten: ["брашно", "хляб", "паста", "спагети", "макарони", "булгур", "овес", "овесени", "пшени", "ечемик", "ръж",
    "грис", "кус-кус", "кускус", "кори", "галет", "тесто", "питк", "палачинк", "мекиц", "баниц", "фиде", "юфка", "сухар",
    "бисквит", "кекс", "пене", "фусили", "талятели", "лазаня", "flour", "bread", "pasta", "spaghetti", "macaroni", "noodle",
    "penne", "fusilli", "lasagn", "dough", "pastry", "pita", "tortilla", "pancake", "crumb", "biscuit", "cake", "wheat",
    "barley", "rye", "oats", "bulgur", "couscous", "semolina", "козунак", "тутманик", "погач", "кифл", "геврек", "пица",
    "кроасан", "pizza", "croissant", "панир", "пане#", "мюсли", "гранол", "корнфлейкс", "зърнена закуска", "breaded",
    "muesli", "granola", "cornflake", "хлеб", "тестен", "ечемич", "шницел", "нъгет"],
  crustaceans: ["скарид", "рак", "раци", "омар", "лангуст", "shrimp", "prawn", "crab", "lobster"],
  eggs: ["яйц", "яйчн", "яйчен", "жълтък", "жълтъц", "белтък", "белтъц", "майонез", "омлет", "egg", "mayonnaise", "omelet",
    "meringue"],
  fish: ["риба", "риби#", "рибн", "рибе", "скумри", "хек", "сьомг", "риба тон", "аншоа", "сардин", "цаца", "шаран",
    "пъстърв", "треск", "лаврак", "ципур", "херинг", "калкан", "пангасиус", "тилапи", "fish", "mackerel", "hake", "salmon",
    "tuna", "anchov", "sardine", "carp#", "trout", "cod#", "codfish", "herring", "sea bass", "seabass", "bream", "pollock",
    "tilapia", "pangasius", "turbot"],
  peanuts: ["фъстъчено масло", "фъстъци", "фъстък", "фъстъч", "peanut"],
  soy: ["соя", "соев", "тофу", "едамаме", "soy", "tofu", "edamame"],
  milk: ["мляко", "млечн", "млечен", "сирене", "кашкавал", "краве масло", "сметана", "сметанов", "извара", "йогурт", "моцарела",
    "пармезан", "айрян", "кефир", "мътеница", "суроватк", "milk", "cheese", "butter", "cream", "yogurt", "yoghurt", "dairy",
    "mozzarella", "parmesan", "kefir", "ayran", "whey", "ghee"],
  nuts: ["орех", "бадем", "лешни", "кашу", "шам фъстъ", "пекан", "макадамия", "ядк", "walnut", "almond", "hazelnut",
    "cashew", "pistachio", "pecan", "macadamia", "nut#", "nuts#"],
  celery: ["целина", "celery", "celeriac"],
  mustard: ["синап", "горчица", "горчич", "mustard"],
  sesame: ["сусам", "тахан", "sesame", "tahini"],
  sulphites: ["вино", "сушени кайсии", "wine", "sulphite", "sulfite"],
  lupin: ["лупина", "lupin"],
  molluscs: ["миди", "калмар", "октопод", "сепия", "охлюв", "mussel", "squid", "octopus", "clam", "oyster", "snail"],
};

const KETO_EXCLUDED = new Set(["sugar", "bread_white", "bread_wholegrain", "pasta", "rice", "flour", "filo_pastry", "cornmeal", "wheat_semolina", "potatoes",
  "bulgur", "oats", "honey", "bananas", "dry_beans", "lentils", "chickpeas", "fresh_yeast", "dry_yeast"]);
const LOW_CARB_EXCLUDED = STRICT_CARB_IDS;
const UNVERIFIED_RETAIL_LABELS = new Set(["filo_pastry", "cinnamon", "cornmeal", "wheat_semolina"]);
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
  const allergen = ing.allergens.find((a) => prefs.allergies.includes(a));
  if (allergen) return `allergen:${allergen}`;
  // These new commodities have intrinsic allergen data but no verified pack-level clearance.
  if (UNVERIFIED_RETAIL_LABELS.has(ing.id) && effectiveAllergies(prefs).length) return "allergen:unverified_retail_label";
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
  if (ing.id === "tofu" && prefs.allowTofu !== true) return "excluded_by_default";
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

/**
 * Gluten-free diets are enforced exactly like a gluten allergy. A group counts as soon as it has a member: children
 * under three eat no portion of the family dishes, yet a group of them is still someone at the table who must not
 * get gluten.
 */
export function effectiveAllergies(prefs: Preferences): string[] {
  const set = new Set(prefs.allergies);
  const glutenFreeGroup = (prefs.dietGroups ?? []).some((group) => group.diet === "gluten_free" && group.adults + group.children > 0);
  if (glutenFreeGroup || householdDiets(prefs).includes("gluten_free")) set.add("gluten");
  return [...set];
}

const wordStart = (word: string) => {
  const whole = word.endsWith("#");
  const escaped = (whole ? word.slice(0, -1) : word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<!\\p{L})${escaped}${whole ? "(?!\\p{L})" : ""}`, "u");
};
const KEYWORD_PATTERNS: Record<string, { word: string; re: RegExp }[]> = Object.fromEntries(
  Object.entries(ALLERGEN_KEYWORDS).map(([a, words]) => [a, words.map((w) => ({ word: w.replace(/#$/, ""), re: wordStart(w) }))]),
);

/**
 * Ordinary food names that hold an allergen word without the allergen: tomato paste is not pasta, bread yeast and
 * baking soda are not bread. They are taken out of a text before it is searched; the words around them still count.
 */
export const NOT_ALLERGENS = ["доматена паста", "мая за хляб", "хлебна мая", "хлебна сода"];
const NOT_ALLERGEN_PATTERNS = NOT_ALLERGENS.map((phrase) => new RegExp(`(?<!\\p{L})${phrase.replace(/ /g, "\\s+")}(?!\\p{L})`, "gu"));

/** Latin letters that look Cyrillic; retail feeds mix the two alphabets inside one word ("opexи", "Kaшкавал"). */
export const LOOKALIKE_LATIN = "aeopcxkmthby";
export const LOOKALIKE_CYRILLIC = "аеорсхкмтнву";

/**
 * Lower-cased text in which a Latin brand is split from a capitalised Cyrillic word glued to it ("BillaОрехи") and
 * every word that has a Cyrillic letter is spelled in Cyrillic only. Whitespace is kept as it was.
 */
export function foldLookalikes(text: string): string {
  return text.replace(/(?<=[a-z])(?=[А-Я])/gu, " ").toLowerCase().replace(/\S+/gu, (word) =>
    /[а-я]/u.test(word) ? word.replace(/[aeopcxkmthby]/g, (c) => LOOKALIKE_CYRILLIC[LOOKALIKE_LATIN.indexOf(c)]!) : word);
}

/**
 * The spellings of a text that are searched for allergen words: as written, and with look-alike letters folded (a hit
 * in either counts, so folding can only add hits). "Овесени ядки" are oat flakes, not nuts: they still read as oats.
 */
function searched(text: string): string[] {
  return [...new Set([text.toLowerCase(), foldLookalikes(text)])].map((spelling) =>
    NOT_ALLERGEN_PATTERNS.reduce((rest, phrase) => rest.replace(phrase, " "),
      spelling.replace(/(овесен(?:и|ите))\s+ядки/gu, "$1 зърна")));
}

/** Allergen keywords found at the start of a word ("рак" matches "раци", not "крака"). */
export function findAllergenWords(text: string, allergies: string[]): { allergen: string; word: string }[] {
  const spellings = searched(text);
  const hits: { allergen: string; word: string }[] = [];
  for (const allergen of allergies) {
    for (const { word, re } of KEYWORD_PATTERNS[allergen] ?? []) {
      if (spellings.some((spelling) => re.test(spelling))) hits.push({ allergen, word });
    }
  }
  return hits;
}

const MAX_MODEL_NOTES = 5;
const MAX_MODEL_NOTE_CHARS = 400;

/**
 * The model's free-text tips, as they may be shown to this household: at most five short ones, and none that names
 * one of its allergens (gluten for a gluten-free diet) or a food it excluded. Tips are optional, so an unsafe one is
 * dropped rather than the whole menu.
 */
export function modelNotes(notes: string[], prefs: Preferences): string[] {
  const allergies = effectiveAllergies(prefs);
  const excluded = prefs.excludedIngredients.map((x) => x.trim().toLowerCase()).filter(Boolean);
  return notes.map((n) => n.trim())
    .filter((n) => n.length > 0 && n.length <= MAX_MODEL_NOTE_CHARS)
    .filter((n) => !findAllergenWords(n, allergies).length && !excluded.some((x) => n.toLowerCase().includes(x)))
    .slice(0, MAX_MODEL_NOTES);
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

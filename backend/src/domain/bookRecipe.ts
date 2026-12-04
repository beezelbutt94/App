/**
 * A recipe from the user's own book as a menu recipe. The stored ingredient list is data the browser could have
 * written, so it is validated again here: catalogue ids only, the catalogue's unit, sane amounts. Allergy, diet,
 * budget and freshness are then checked by the same functions as every other menu change.
 */
import { excludedFoodInText } from "./foodExclusions.js";
import { effectiveAllergies, excludesTofu, findAllergenWords } from "./safety.js";
import type { Ingredient, MealType, Preferences, Recipe } from "./types.js";

export interface BookEntry {
  id: string; title: string; servings: number | null; ingredients_json: unknown;
  ingredients_text: string | null; instructions_text: string | null;
}

const UNIT = { kg: "g", l: "ml", pc: "pc" } as const;
const MAX_PER_PORTION = { g: 1500, ml: 1500, pc: 12 } as const;

export type BookRecipe = { ok: true; recipe: Recipe } | { ok: false; problems: string[] };

export function bookRecipe(entry: BookEntry, mealType: MealType, id: string, ingredients: Map<string, Ingredient>,
  prefs: Preferences): BookRecipe {
  const problems: string[] = [];
  const servings = entry.servings;
  if (!Number.isInteger(servings) || servings! < 1 || servings! > 20) problems.push("The recipe has no valid number of portions.");
  const list = Array.isArray(entry.ingredients_json) ? entry.ingredients_json : null;
  if (!list?.length || list.length > 60) problems.push("Not every ingredient of this recipe is recognised.");
  if (problems.length) return { ok: false, problems };

  const items: Recipe["ingredients"] = [];
  const seen = new Set<string>();
  for (const raw of list!) {
    const x = raw as { ingredient_id?: unknown; quantity?: unknown; unit?: unknown };
    const ing = typeof x.ingredient_id === "string" ? ingredients.get(x.ingredient_id) : undefined;
    const quantity = Number(x.quantity);
    if (!ing) { problems.push(`Unknown ingredient ${String(x.ingredient_id).slice(0, 40)}.`); continue; }
    const unit = UNIT[ing.baseUnit];
    if (x.unit !== unit) { problems.push(`${ing.id} must be measured in ${unit}.`); continue; }
    const perPortion = Math.round((quantity / servings!) * 100) / 100;
    if (!Number.isFinite(quantity) || perPortion <= 0 || perPortion > MAX_PER_PORTION[unit]) {
      problems.push(`${ing.id} has an unrealistic amount per portion.`); continue;
    }
    if (seen.has(ing.id)) { problems.push(`${ing.id} is listed twice.`); continue; }
    seen.add(ing.id);
    items.push({ ingredientId: ing.id, quantityPerPortion: perPortion, unit });
  }
  // The text can name a food the mapped list missed ("a spoon of peanut butter"): any allergen word rules it out.
  const text = [entry.title, entry.ingredients_text ?? "", entry.instructions_text ?? ""].join(" \n ");
  const unwanted = excludedFoodInText(prefs, ingredients)(text);
  if (unwanted) problems.push(`The recipe text mentions excluded food "${unwanted}".`);
  if (excludesTofu(text, prefs)) problems.push("The recipe text includes excluded tofu.");
  for (const hit of findAllergenWords(text, effectiveAllergies(prefs as Preferences))) {
    problems.push(`The recipe text mentions "${hit.word}" (${hit.allergen}).`);
  }
  if (problems.length) return { ok: false, problems };
  const kcal = Math.round(items.reduce((s, x) => s + (x.unit === "pc" ? x.quantityPerPortion : x.quantityPerPortion / 1000) *
    (ingredients.get(x.ingredientId)!.kcalPerUnit ?? 0), 0));
  const steps = (entry.instructions_text ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 30).map((s) => s.slice(0, 1000));
  return { ok: true, recipe: {
    id, name: entry.title.trim().slice(0, 240), mealType, ingredients: items,
    steps: steps.length ? steps : [prefs.locale === "bg" ? "Пригответе по вашата рецепта." : "Cook following your recipe."],
    prepMinutes: 30, kcalPerPortion: kcal, difficulty: "moderate", cuisine: "international",
  } };
}

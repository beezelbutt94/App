import { toBaseQuantity } from "./grocery.js";
import type { Ingredient, Recipe } from "./types.js";

export interface Macros { protein_g: number; carbs_g: number; fat_g: number }

/**
 * Protein, carbohydrate and fat per portion, from the ingredient table rather than the model: the
 * catalogue stores grams per base unit (kg, l or piece). Incomplete or invalid data returns null:
 * a partly unknown meal must not look like a verified low-fat/high-protein estimate.
 */
export function macroTotalsPerPortion(recipe: Pick<Recipe, "ingredients">, ingredients: Map<string, Ingredient>): Macros | null {
  if (!recipe.ingredients.length) return null;
  const sum = { protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const item of recipe.ingredients) {
    const ing = ingredients.get(item.ingredientId);
    if (!ing || [ing.proteinPerUnit, ing.carbsPerUnit, ing.fatPerUnit]
      .some((value) => value === null || !Number.isFinite(value) || value < 0)) return null;
    const qty = toBaseQuantity(item.quantityPerPortion, item.unit);
    sum.protein_g += qty * (ing.proteinPerUnit ?? 0);
    sum.carbs_g += qty * (ing.carbsPerUnit ?? 0);
    sum.fat_g += qty * (ing.fatPerUnit ?? 0);
  }
  return sum;
}

/** Round only for display, after complete-data validation and accumulation. */
export function macrosPerPortion(recipe: Pick<Recipe, "ingredients">, ingredients: Map<string, Ingredient>): Macros | null {
  const sum = macroTotalsPerPortion(recipe, ingredients);
  return sum && { protein_g: Math.round(sum.protein_g), carbs_g: Math.round(sum.carbs_g), fat_g: Math.round(sum.fat_g) };
}

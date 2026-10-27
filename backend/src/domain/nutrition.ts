import { toBaseQuantity } from "./grocery.js";
import type { Ingredient, Recipe } from "./types.js";

export interface Macros { protein_g: number; carbs_g: number; fat_g: number }

/**
 * Protein, carbohydrate and fat per portion, from the ingredient table rather than the model: the
 * catalogue stores grams per base unit (kg, l or piece). Ingredients without data count as zero;
 * returns null when none of the recipe's ingredients has any.
 */
export function macrosPerPortion(recipe: Pick<Recipe, "ingredients">, ingredients: Map<string, Ingredient>): Macros | null {
  let known = false;
  const sum = { protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const item of recipe.ingredients) {
    const ing = ingredients.get(item.ingredientId);
    if (!ing || (ing.proteinPerUnit === null && ing.carbsPerUnit === null && ing.fatPerUnit === null)) continue;
    known = true;
    const qty = toBaseQuantity(item.quantityPerPortion, item.unit);
    sum.protein_g += qty * (ing.proteinPerUnit ?? 0);
    sum.carbs_g += qty * (ing.carbsPerUnit ?? 0);
    sum.fat_g += qty * (ing.fatPerUnit ?? 0);
  }
  if (!known) return null;
  return { protein_g: Math.round(sum.protein_g), carbs_g: Math.round(sum.carbs_g), fat_g: Math.round(sum.fat_g) };
}

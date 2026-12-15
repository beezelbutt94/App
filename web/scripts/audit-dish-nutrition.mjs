/** From backend/: node --import tsx ../web/scripts/audit-dish-nutrition.mjs */
import { LIBRARY } from "../../backend/src/library/recipes.ts";
import { LITTLE_RECIPES } from "../../backend/src/library/littleRecipes.ts";
import { COMPOSED_MEALS } from "../../backend/src/library/composedMeals.ts";
import nutrition from "../lib/dishNutrition.ts";

const essentials = ["energy_kcal", "energy_kj", "protein", "carbs", "fat", "saturates", "sugars", "salt"];
for (const [catalog, recipes] of Object.entries({ library: LIBRARY, composed: COMPOSED_MEALS, little: LITTLE_RECIPES })) {
  const keys = [...essentials, "fibre", "iron", "vitamin_c"];
  const coverage = Object.fromEntries(keys.map(key => [key, 0]));
  const incomplete = [];
  for (const recipe of recipes) {
    const result = nutrition.menuDishNutrition(recipe.ingredients.map(([ingredient_id, quantity_per_portion, unit]) =>
      ({ ingredient_id, quantity_per_portion, unit })), recipe.id);
    for (const key of keys) if (result?.values[key]) coverage[key]++;
    const missing = essentials.filter(key => !result?.values[key]);
    if (missing.length) incomplete.push({ recipe: recipe.id, missing });
  }
  console.log(JSON.stringify({ catalog, recipes: recipes.length, coverage, incomplete }));
}

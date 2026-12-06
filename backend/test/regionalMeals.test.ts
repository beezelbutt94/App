import { describe, expect, it } from "vitest";
import { STRICT_CARB_IDS } from "../src/board/guards.js";
import type { Preferences } from "../src/domain/types.js";
import { buildRecipeImportPlan } from "../src/library/catalogImport.js";
import { COMPOSED_MEALS } from "../src/library/composedMeals.js";
import { BULGARIAN_PLANT_MAINS } from "../src/library/plantRecipes.js";
import { candidates } from "../src/library/planner.js";
import { LIBRARY, type LibraryRecipe } from "../src/library/recipes.js";
import { REGIONAL_DINNER_RECIPES } from "../src/library/regionalDinnerRecipes.js";
import { checkFeasibility } from "../src/planner/generate.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

const ingredients = catalog();
const ids = (rows: readonly LibraryRecipe[]) => new Set(rows.map(r => r.id));
const added = ids([...BULGARIAN_PLANT_MAINS, ...REGIONAL_DINNER_RECIPES]);
const mains = LIBRARY.filter(r => added.has(r.id));
const plant = mains.filter(r => r.ingredients.every(([id]) => !ingredients.get(id)!.isAnimal && id !== "honey"));

function dinnerPool(overrides: Partial<Preferences>, missing?: string) {
  const preferences = prefs({ adults: 1, children: 0, budgetEur: 100, ...overrides });
  const startDate = "2026-12-03";
  const offers = { byIngredient: catalogOffers(id => id !== missing), staleChains: [] };
  const { prices, allowed } = checkFeasibility({ prefs: preferences, ingredients, startDate, offers, stores: [] });
  return candidates({ prefs: preferences, ingredients, prices, startDate, offersByIngredient: offers.byIngredient,
    allowedIds: new Set(allowed.map(i => i.id)) }, "dinner").filter(c => added.has(c.lib.id));
}

describe("regional plant-based and lower-carbohydrate dinners", () => {
  it("adds distinct, bilingual mains with complete canonical ingredient and nutrient records", () => {
    expect(mains).toHaveLength(11);
    expect(plant).toHaveLength(8);
    const signature = (row: LibraryRecipe) => row.ingredients.map(([id]) => id).sort().join("|");
    const incumbent = new Set([...LIBRARY.filter(r => !added.has(r.id)), ...COMPOSED_MEALS].map(signature));
    expect(new Set(mains.map(signature)).size).toBe(mains.length);
    const drafts = buildRecipeImportPlan(mains, ingredients);
    expect(drafts.rejected).toEqual([]);
    expect(drafts.complete_count).toBe(mains.length);
    for (const recipe of mains) {
      expect(incumbent.has(signature(recipe)), recipe.id).toBe(false);
      expect(recipe.meals).toEqual(["lunch", "dinner"]);
      expect(recipe.retailLabelReview).toBe("pending");
      expect(recipe.ingredients.flatMap(([id]) => ingredients.get(id)!.allergens)
        .filter(a => a === "eggs" || a === "milk"), recipe.id).toEqual([]);
      expect(recipe.steps.bg.length).toBe(recipe.steps.en.length);
      expect(recipe.steps.bg.length).toBeGreaterThanOrEqual(3);
      const draft = drafts.recipes.find(r => r.source_slug === recipe.id)!;
      expect(draft.version.published_at).toBeNull();
      expect(draft.nutrition.verified).toBe(false);
      if (ids(REGIONAL_DINNER_RECIPES).has(recipe.id)) {
        expect(recipe.ingredients.some(([id]) => STRICT_CARB_IDS.has(id)), recipe.id).toBe(false);
        // Base adult portion, before household scaling. This is a catalog regression bound.
        expect(draft.nutrition.carbs_g_per_portion, recipe.id).toBeLessThanOrEqual(25);
      }
    }
  });

  it("exposes the right dishes to real menu candidates and withholds label-pending recipes for allergies", () => {
    expect(new Set(dinnerPool({ diet: "vegan" }).map(c => c.lib.id))).toEqual(ids(plant));
    const lowCarb = dinnerPool({ diet: "low_carb" });
    for (const id of ids(REGIONAL_DINNER_RECIPES)) {
      expect(lowCarb.some(c => c.lib.id === id && c.recipe.culinarySourceId === id), id).toBe(true);
    }
    expect(dinnerPool({ allergies: ["milk"] })).toEqual([]);
    expect(dinnerPool({ allergies: ["eggs"] })).toEqual([]);
    expect(dinnerPool({ allergies: ["nuts"] })).toEqual([]);
    expect(dinnerPool({ diet: "vegan" }, "walnuts").some(c =>
      c.lib.ingredients.some(([id]) => id === "walnuts"))).toBe(false);
  });
});

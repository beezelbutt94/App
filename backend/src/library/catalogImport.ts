import { createHash } from "node:crypto";
import type { Ingredient, RecipeUnit } from "../domain/types.js";
import type { LibraryRecipe } from "./recipes.js";

/**
 * Stable UUIDv5 identities allow interrupted draft staging to be safely retried.
 * Content changes intentionally alter the version UUID, and the DB's UNIQUE(recipe_id,version_no)
 * blocks silent overwrites of an existing published or staged revision.
 */
const NAMESPACE_HEX = "81d22ae45f415921b0b03e863c268181";
export function catalogUUID(name: string): string {
  const bytes = createHash("sha1").update(Buffer.from(NAMESPACE_HEX, "hex")).update(name, "utf8").digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join("-");
}
const rounded = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const stableHash = (value: unknown) => createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex");
const baseRecipeUnit: Record<Ingredient["baseUnit"], RecipeUnit> = { kg: "g", l: "ml", pc: "pc" };

export interface StagedLegacyRecipe {
  source_slug: string;
  source_sha256: string;
  recipe: { id: string; slug: string };
  version: {
    id: string; recipe_id: string; version_no: 1; title_bg: string; title_en: string;
    meal_types: string[]; cuisine: string; difficulty: string;
    servings: 1; prep_minutes: number; cook_minutes: 0; metadata: Record<string, string | boolean>;
    published_at: null;
  };
  ingredients: Array<{
    recipe_version_id: string; position: number; ingredient_id: string;
    quantity_per_portion: number; unit: RecipeUnit; optional: false;
  }>;
  steps: Array<{
    recipe_version_id: string; position: number;
    instruction_bg: string; instruction_en: string;
  }>;
  nutrition: {
    recipe_version_id: string; kcal_per_portion: number | null;
    protein_g_per_portion: number | null; carbs_g_per_portion: number | null;
    fat_g_per_portion: number | null; complete: boolean;
    verified: false; calculation_version: "canonical-ingredient-v1";
    evidence: { origin: string; ingredient_catalog: string; review_required: true };
  };
}

export interface RecipeImportPlan {
  source_hash: string;
  recipes: StagedLegacyRecipe[];
  rejected: Array<{ slug: string; reasons: string[] }>;
  complete_count: number;
}

export function buildRecipeImportPlan(
  library: readonly LibraryRecipe[],
  catalog: ReadonlyMap<string, Ingredient>
): RecipeImportPlan {
  const seen = new Set<string>();
  const recipes: StagedLegacyRecipe[] = [];
  const rejected: RecipeImportPlan["rejected"] = [];
  for (const row of library) {
    const reasons: string[] = [];
    if (!/^[a-z0-9][a-z0-9_-]{2,127}$/.test(row.id)) reasons.push("invalid_slug");
    if (seen.has(row.id)) reasons.push("duplicate_slug");
    seen.add(row.id);
    if (!row.meals.length || row.meals.length > 4 || new Set(row.meals).size !== row.meals.length) reasons.push("invalid_meal_types");
    if (!row.ingredients.length || row.ingredients.length > 250) reasons.push("invalid_ingredient_count");
    if (!row.steps.bg.length || row.steps.bg.length !== row.steps.en.length || row.steps.bg.length > 100) reasons.push("invalid_steps");
    if (!(row.prepMinutes >= 0 && row.prepMinutes <= 1440)) reasons.push("invalid_time");
    if (!row.name.bg.trim() || !row.name.en.trim()) reasons.push("missing_translation");
    const ingredientIds = new Set<string>();
    for (const [id, amount, unit] of row.ingredients) {
      const ingredient = catalog.get(id);
      if (!ingredient) reasons.push("unknown_ingredient:" + id);
      else if (unit !== baseRecipeUnit[ingredient.baseUnit]) reasons.push("invalid_dimension:" + id);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1e6) reasons.push("invalid_amount:" + id);
      if (ingredientIds.has(id)) reasons.push("duplicate_ingredient:" + id);
      ingredientIds.add(id);
    }
    for (let i = 0; i < row.steps.bg.length; i++) {
      if (!row.steps.bg[i]?.trim() || !row.steps.en[i]?.trim() ||
        row.steps.bg[i]!.length > 4000 || row.steps.en[i]!.length > 4000) reasons.push("invalid_step:" + i);
    }
    if (reasons.length) {
      rejected.push({ slug: row.id, reasons });
      continue;
    }

    const source_sha256 = stableHash(row);
    const recipeId = catalogUUID("recipe:" + row.id);
    const versionId = catalogUUID("recipe-version:" + row.id + ":1:" + source_sha256);
    const macros: Array<[keyof Pick<Ingredient, "kcalPerUnit" | "proteinPerUnit" | "carbsPerUnit" | "fatPerUnit">, number | null]> = [
      ["kcalPerUnit", 0], ["proteinPerUnit", 0], ["carbsPerUnit", 0], ["fatPerUnit", 0],
    ];
    let complete = true;
    for (const [ingredientId, quantity, unit] of row.ingredients) {
      const ingredient = catalog.get(ingredientId)!;
      const base = unit === "pc" ? quantity : quantity / 1000;
      for (const metric of macros) {
        const perUnit = ingredient[metric[0]];
        if (perUnit === null || !Number.isFinite(perUnit)) {
          metric[1] = null;
          complete = false;
        } else if (metric[1] !== null) {
          metric[1] += base * perUnit;
        }
      }
    }
    const metricValue = (i: number) => complete ? rounded(macros[i]![1]!) : null;
    recipes.push({
      source_slug: row.id, source_sha256,
      recipe: { id: recipeId, slug: row.id },
      version: {
        id: versionId, recipe_id: recipeId, version_no: 1,
        title_bg: row.name.bg, title_en: row.name.en,
        meal_types: [...row.meals], cuisine: row.cuisine, difficulty: row.difficulty,
        servings: 1, prep_minutes: row.prepMinutes, cook_minutes: 0,
        metadata: { source: "legacy_library", source_sha256, primary_protein: row.protein,
          ...(row.culinaryReference ? { culinary_reference: row.culinaryReference, instruction_author: "KoShiYam" } : {}),
          ...(row.retailLabelReview ? { retail_label_review: row.retailLabelReview } : {}),
          requires_editorial_review: true },
        published_at: null,
      },
      ingredients: row.ingredients.map(([id, q, unit], index) => ({
        recipe_version_id: versionId, position: index + 1,
        ingredient_id: id, quantity_per_portion: q, unit, optional: false,
      })),
      steps: row.steps.bg.map((bg, index) => ({
        recipe_version_id: versionId, position: index + 1,
        instruction_bg: bg, instruction_en: row.steps.en[index]!,
      })),
      nutrition: {
        recipe_version_id: versionId,
        kcal_per_portion: metricValue(0),
        protein_g_per_portion: metricValue(1),
        carbs_g_per_portion: metricValue(2),
        fat_g_per_portion: metricValue(3),
        complete, verified: false, calculation_version: "canonical-ingredient-v1",
        evidence: { origin: "legacy_library", ingredient_catalog: "public.ingredients", review_required: true },
      },
    });
  }
  return { source_hash: stableHash(library), recipes, rejected,
    complete_count: recipes.filter(r => r.nutrition.complete).length };
}

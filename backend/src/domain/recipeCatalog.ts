/** Recipe catalog v1 contract. Additive to backend/domain/types.ts and legacy in-code LIBRARY. */
export type BaseUnit = "kg" | "l" | "pc";
export type RecipeMeasureUnit = "g" | "ml" | "pc" | "tsp" | "tbsp";
export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

export interface RecipeVersionRow {
  id: string; // UUID, stable content version for Room caching
  recipe_id: string; // UUID, stable logical recipe identity
  version_no: number;
  title_bg: string;
  title_en: string;
  meal_types: MealSlot[];
  servings: number;
  prep_minutes: number;
  cook_minutes: number;
  difficulty: "novice" | "moderate" | "test_of_skill" | "master_chef";
  published_at: string | null;
  metadata: Record<string, unknown>;
}

export interface RecipeIngredientRow {
  recipe_version_id: string;
  position: number;
  ingredient_id: string; // existing public.ingredients.id TEXT slug
  quantity_per_portion: number; // decimal in SQL; do not use binary floats for billing
  unit: RecipeMeasureUnit;
  optional: boolean;
}

export interface RecipeNutritionRow {
  recipe_version_id: string;
  kcal_per_portion: number | null;
  protein_g_per_portion: number | null;
  carbs_g_per_portion: number | null;
  fat_g_per_portion: number | null;
  complete: boolean;
  verified: boolean;
  calculation_version: string;
}

export interface RecipeCatalogChange {
  epoch: number; // allocated by a publisher transaction that locks recipe_catalog_control
  recipe_id: string;
  recipe_version_id: string | null;
  action: "upsert" | "delete";
}

export interface ScrapedProductForMatching {
  productId: string; // Existing public.products.id; no raw scraped document writes
  rawName: string;
  brand?: string | null;
  chainCode: string;
}

export interface CanonicalIngredientForMatching {
  id: string;
  nameBg: string;
  nameEn: string;
  aliases: string[];
  baseUnit: BaseUnit;
  allergens: string[]; // Never infer the product's declared allergens from a name alone
}

export interface ProposedProductMatch {
  productId: string;
  ingredientId: string;
  score: number; // ranking only, not authorization or allergen-safety evidence
  method: "alias" | "lexical";
  proposedPackSize: number | null;
  proposedPackUnit: BaseUnit | null;
  status: "pending";
  reasons: string[];
}

/** Canonical comparison tokens; source provenance, allergen and preparation claims are NOT discarded. */
export function normalizeProductText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("bg-BG")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

const packPattern = /(?:^|[^\p{L}\p{N}])(?:(\d+)\s*[xх×]\s*)?(\d+(?:[.,]\d+)?)\s*(кг|kg|гр|г|g|ml|мл|l|л|бр|pcs)(?=$|[^\p{L}])/iu;
const basePackUnits: Record<string, [BaseUnit, number]> = {
  "кг": ["kg", 1], "kg": ["kg", 1], "гр": ["kg", 0.001],
  "г": ["kg", 0.001], "g": ["kg", 0.001],
  "ml": ["l", 0.001], "мл": ["l", 0.001], "l": ["l", 1], "л": ["l", 1],
  "бр": ["pc", 1], "pcs": ["pc", 1],
};

export function proposedProductPack(rawName: string): { size: number; unit: BaseUnit } | null {
  const result = rawName.normalize("NFKC").toLocaleLowerCase("bg-BG").match(packPattern);
  if (!result) return null;
  const multiplier = result[1] ? Number(result[1]) : 1;
  const number = Number(result[2]?.replace(",", "."));
  const conversion = basePackUnits[result[3] ?? ""];
  if (!conversion || !Number.isFinite(number) || number <= 0 || !Number.isSafeInteger(multiplier)
    || multiplier <= 0 || multiplier > 1000) return null;
  const size = number * multiplier * conversion[1];
  return Number.isFinite(size) && size > 0 && size <= 10000
    ? { size: Math.round(size * 1e6) / 1e6, unit: conversion[0] } : null;
}

const promotionWords = new Set(["promo", "промо", "промоция", "оферта", "намаление"]);
function searchableProductName(rawName: string, brand?: string | null): string {
  let withoutPack = rawName.replace(packPattern, " ");
  const normBrand = normalizeProductText(brand ?? "");
  let normalized = normalizeProductText(withoutPack);
  if (normBrand && normalized.startsWith(normBrand + " ")) {
    normalized = normalized.slice(normBrand.length).trim();
  }
  return normalized.split(" ").filter(token => !promotionWords.has(token)).join(" ");
}

function scoreAlias(name: string, alias: string): { score: number; method: "alias" | "lexical" } {
  if (!alias) return { score: 0, method: "lexical" };
  if (name === alias) return { score: 1, method: "alias" };
  // Whole-word phrases: never treat partial spelling as a definitive identity.
  if ((` ${name} `).includes(` ${alias} `)) {
    return { score: alias.includes(" ") ? 0.94 : 0.85, method: "alias" };
  }
  const words = new Set(name.split(" ").filter(Boolean));
  const aliasWords = new Set(alias.split(" ").filter(Boolean));
  const matched = [...aliasWords].filter(word => words.has(word)).length;
  const precision = matched / (words.size || 1);
  const recall = matched / (aliasWords.size || 1);
  const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
  return { score: Math.round(f1 * 0.75 * 10000) / 10000, method: "lexical" };
}

/**
 * Rank *candidates* for a human/privileged normalization queue.
 * Never updates products.ingredient_id or makes a food safety claim.
 * Call after cheap indexed alias/FTS retrieval, not as an O(products * ingredients) DB scan.
 */
export function proposeIngredientMatches(
  product: ScrapedProductForMatching,
  dictionary: readonly CanonicalIngredientForMatching[],
  maxResults = 8
): ProposedProductMatch[] {
  const name = searchableProductName(product.rawName, product.brand);
  if (!name) return [];
  const pack = proposedProductPack(product.rawName);
  return dictionary.flatMap(ingredient => {
    const aliases = [ingredient.nameBg, ingredient.nameEn, ...ingredient.aliases]
      .map(normalizeProductText).filter(Boolean);
    const best = aliases.reduce((acc, alias) => {
      const next = scoreAlias(name, alias);
      return next.score > acc.score ? next : acc;
    }, { score: 0, method: "lexical" as "alias" | "lexical" });
    if (best.score < 0.45) return [];
    const compatiblePack = pack?.unit === ingredient.baseUnit ? pack : null;
    return [{
      productId: product.productId, ingredientId: ingredient.id,
      score: best.score, method: best.method,
      proposedPackSize: compatiblePack?.size ?? null,
      proposedPackUnit: compatiblePack?.unit ?? null,
      status: "pending" as const,
      reasons: [
        best.score < 0.9 ? "manual_identity_review_required" : "candidate_not_approved",
        !compatiblePack ? "pack_conversion_unverified" : "pack_unit_compatible",
        "label_allergens_and_composition_unverified",
      ],
    }];
  }).sort((a, b) => b.score - a.score || a.ingredientId.localeCompare(b.ingredientId))
    .slice(0, Math.min(30, Math.max(1, Math.trunc(maxResults))));
}

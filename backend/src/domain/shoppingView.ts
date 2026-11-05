/**
 * Shopping-mode projection for Web and Android.
 * Keeps the canonical grocery maths untouched while making every purchase
 * understandable: what is needed, why, how many packs, and what's left.
 */
import type { GroceryResult } from "./grocery.js";
import type { Ingredient, PlanDraft } from "./types.js";

export interface ShoppingViewItem {
  ingredientId: string;
  name: string;
  category: string;
  trip: number;
  shopOn: string;
  needed: number;
  purchased: number;
  leftover: number;
  unit: "kg" | "l" | "pc";
  packs: number;
  costEur: number;
  priceSource: string;
  estimated: boolean;
  recipeNames: string[];
}

export interface ShoppingViewGroup {
  category: string;
  items: ShoppingViewItem[];
}

export interface ShoppingView {
  groups: ShoppingViewGroup[];
  pricedSubtotalEur: number;
  estimatedSubtotalEur: number;
  missingIngredientIds: string[];
  complete: boolean;
}

const money = (value: number) => Math.round(value * 100) / 100;

/**
 * Read-only view model. An incomplete list must never present a complete
 * checkout total. "baseline" is an estimate, not a confirmed store price.
 */
export function buildShoppingView(
  grocery: GroceryResult,
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
): ShoppingView {
  const recipes = new Map(plan.recipes.map((recipe) => [recipe.id, recipe]));
  const usedBy = new Map<string, Set<string>>();
  for (const day of plan.days) {
    for (const meal of day.meals) {
      const recipe = recipes.get(meal.recipeId);
      if (!recipe) continue;
      const items = [...recipe.ingredients, ...(recipe.addOns ?? []).flatMap((a) => a.ingredients)];
      for (const item of items) {
        const names = usedBy.get(item.ingredientId) ?? new Set<string>();
        names.add(recipe.name);
        usedBy.set(item.ingredientId, names);
      }
    }
  }

  const byCategory = new Map<string, ShoppingViewItem[]>();
  let priced = 0;
  let estimated = 0;
  for (const line of grocery.lines) {
    const ingredient = ingredients.get(line.ingredientId);
    const category = ingredient?.category ?? "other";
    const isEstimate = line.priceSource === "baseline";
    if (isEstimate) estimated += line.cost;
    else priced += line.cost;
    const item: ShoppingViewItem = {
      ingredientId: line.ingredientId,
      name: ingredient?.nameBg ?? line.ingredientId,
      category,
      trip: line.trip,
      shopOn: line.shopOn,
      needed: line.quantityNeeded,
      purchased: line.packs * line.offer.packSize,
      leftover: line.leftover,
      unit: ingredient?.baseUnit ?? "kg",
      packs: line.packs,
      costEur: line.cost,
      priceSource: line.priceSource,
      estimated: isEstimate,
      recipeNames: [...(usedBy.get(line.ingredientId) ?? [])].sort(),
    };
    const group = byCategory.get(category) ?? [];
    group.push(item);
    byCategory.set(category, group);
  }

  const groups = [...byCategory].sort(([a], [b]) => a.localeCompare(b)).map(([category, items]) => ({
    category,
    items: items.sort((a, b) => a.name.localeCompare(b.name, "bg") || a.trip - b.trip),
  }));
  return {
    groups,
    pricedSubtotalEur: money(priced),
    estimatedSubtotalEur: money(estimated),
    missingIngredientIds: [...new Set(grocery.missing)].sort(),
    complete: grocery.missing.length === 0 && grocery.late.length === 0,
  };
}

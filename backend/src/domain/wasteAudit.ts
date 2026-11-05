/**
 * Read-only zero-waste audit. Uses the already validated grocery basket; never
 * changes purchase quantities, price sources, allergy decisions or meal plans.
 * Quantities are in each ingredient's canonical base unit (kg, l or pieces).
 */
import { computeNeeds, type GroceryResult } from "./grocery.js";
import type { Ingredient, PlanDraft } from "./types.js";

export interface WasteAuditLine {
  ingredientId: string;
  trip: number;
  required: number;
  purchased: number;
  leftover: number;
  leftoverShare: number;
  recipeCount: number;
}

export interface WasteAudit {
  lines: WasteAuditLine[];
  sharedIngredientCount: number;
  leftoverIngredientCount: number;
  /** A dimensionless average: never add kg, litres and pieces together. */
  averageLeftoverShare: number;
  missingIngredients: string[];
}

export function auditGroceryWaste(
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
  grocery: GroceryResult,
  portions: number,
): WasteAudit {
  const usedBy = new Map<string, Set<string>>();
  for (const recipe of plan.recipes) {
    for (const item of [...recipe.ingredients, ...(recipe.addOns ?? []).flatMap(a => a.ingredients)]) {
      if (!usedBy.has(item.ingredientId)) usedBy.set(item.ingredientId, new Set());
      usedBy.get(item.ingredientId)!.add(recipe.id);
    }
  }

  const needs = new Map(computeNeeds(plan, ingredients, portions)
    .map(n => [`${n.ingredientId}:${n.trip}`, n]));
  const lines: WasteAuditLine[] = grocery.lines.map(line => {
    const required = needs.get(`${line.ingredientId}:${line.trip}`)?.quantity ?? line.quantityNeeded;
    const purchased = line.packs * line.offer.packSize;
    const leftover = Math.max(0, purchased - required);
    return {
      ingredientId: line.ingredientId,
      trip: line.trip,
      required,
      purchased,
      leftover,
      leftoverShare: purchased > 0 ? Math.min(1, leftover / purchased) : 0,
      recipeCount: usedBy.get(line.ingredientId)?.size ?? 0,
    };
  });
  return {
    lines,
    sharedIngredientCount: new Set(lines.filter(l => l.recipeCount > 1).map(l => l.ingredientId)).size,
    leftoverIngredientCount: lines.filter(l => l.leftover > 1e-9).length,
    averageLeftoverShare: lines.length
      ? lines.reduce((sum, l) => sum + l.leftoverShare, 0) / lines.length
      : 0,
    missingIngredients: [...grocery.missing],
  };
}

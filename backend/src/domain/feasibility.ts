/**
 * Budget feasibility, checked BEFORE any AI call. An impossibly low budget gets an immediate,
 * friendly answer with the minimum that works and the number of days the budget does cover.
 */
import { householdKcalPerDay } from "./household.js";
import type { Ingredient, Preferences } from "./types.js";

// A varied, cooked-from-scratch diet costs noticeably more per kcal than the single cheapest staple.
const VARIETY_FACTOR = 1.6;
const STAPLE_CATEGORIES = new Set(["grains", "legumes", "produce", "eggs", "dairy", "bakery", "frozen", "plant_protein"]);

export interface Feasibility {
  feasible: boolean;
  estimatedMinimumEur: number;
  eurPerKcal: number;
  maxDaysForBudget: number;
}

export function assessBudget(
  prefs: Preferences,
  ingredients: Map<string, Ingredient>,
  bestPrices: Map<string, { perUnit: number }>,
): Feasibility {
  const perKcal: number[] = [];
  for (const [id, price] of bestPrices) {
    const ing = ingredients.get(id);
    if (!ing || !ing.kcalPerUnit || ing.kcalPerUnit <= 0 || !STAPLE_CATEGORIES.has(ing.category)) continue;
    perKcal.push(price.perUnit / ing.kcalPerUnit);
  }
  perKcal.sort((a, b) => a - b);
  // Median of the eight cheapest calorie sources: a minimal but realistic basket.
  const basket = perKcal.slice(0, 8);
  const eurPerKcal = basket.length ? basket[Math.floor(basket.length / 2)]! : 0.002;
  const daily = householdKcalPerDay(prefs) * eurPerKcal * VARIETY_FACTOR;
  const minimum = Math.ceil(daily * prefs.days * 100) / 100;
  return {
    feasible: prefs.budgetEur >= minimum,
    estimatedMinimumEur: Math.ceil(minimum),
    eurPerKcal,
    maxDaysForBudget: daily > 0 ? Math.floor(prefs.budgetEur / daily) : prefs.days,
  };
}

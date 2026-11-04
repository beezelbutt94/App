/** Reproducible local planner assessment. Optional third argument: a frozen public retail-price snapshot. */
import { readFileSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { planFromLibrary } from "../src/library/planner.js";
import { checkFeasibility, finalList } from "../src/planner/generate.js";
import { assembleOffers, withEstimates, type StoreInfo, type OfferRow, type BaselineRow } from "../src/planner/data.js";
import { shortLifeIngredients } from "../src/board/guards.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import { toBaseQuantity } from "../src/domain/grocery.js";
import { catalog, catalogOffers } from "../test/catalog.js";
import { prefs } from "../test/fixtures.js";
import type { Ingredient, Preferences } from "../src/domain/types.js";

interface RetailSnapshot {
  capturedAt: string; date: string; fresh: boolean; stores: StoreInfo[];
  ingredients: Record<string, unknown>[]; offers: OfferRow[]; baseline: BaselineRow[];
}
const snapshot: RetailSnapshot | null = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], "utf8")) : null;
const produce = new Set(["carrots", "cabbage", "tomatoes", "canned_tomatoes", "tomato_passata", "peppers", "spinach",
  "frozen_spinach", "frozen_peas", "frozen_mixed_veg", "zucchini", "pumpkin", "cucumbers", "lettuce", "mushrooms",
  "leeks", "apples", "bananas", "oranges"]);
const family = { adults: 2, children: 2, childrenAges: [5, 1], budgetEur: 300 };
const cases: [string, Partial<Preferences>][] = [
  ["reported-family", family], ["adult-budget-90", { budgetEur: 90 }], ["adult-budget-150", { budgetEur: 150 }],
  ["vegetarian", { diet: "vegetarian", budgetEur: 120 }], ["vegan", { diet: "vegan", budgetEur: 120 }],
  ["pescatarian", { diet: "pescatarian", budgetEur: 120 }], ["keto", { diet: "keto", budgetEur: 150 }],
  ["low-carb", { diet: "low_carb", budgetEur: 120 }], ["high-protein", { diet: "high_protein", budgetEur: 150 }],
  ["gluten-free", { diet: "gluten_free", budgetEur: 120 }], ["egg-allergy", { allergies: ["eggs"], budgetEur: 150 }],
  ["milk-allergy", { allergies: ["milk"], budgetEur: 150 }], ["tight-budget", { budgetEur: 35 }],
  ["two-weeks", { ...family, days: 14, budgetEur: 600 }], ["five-meals", { ...family, mealsPerDay: 5 }],
  ["single-dinner", { budgetEur: 70, mealsPerDay: 1 }],
  ["adult-calorie-target-with-children", { ...family, calorieTargetPerAdult: 1500 }],
  ["halal", { diet: "halal", budgetEur: 150 }], ["month", { ...family, days: 30, budgetEur: 1200 }],
];
function ingredientsFromSnapshot(s: RetailSnapshot): Map<string, Ingredient> {
  return new Map(s.ingredients.map((r) => [String(r.id), {
    id: String(r.id), nameEn: String(r.name_en), nameBg: String(r.name_bg), category: String(r.category),
    baseUnit: r.base_unit as Ingredient["baseUnit"], perishability: r.perishability as Ingredient["perishability"],
    shelfLifeDays: Number(r.shelf_life_days), allergens: (r.allergens as string[]) ?? [],
    isAnimal: Boolean(r.is_animal), isMeat: Boolean(r.is_meat), isFish: Boolean(r.is_fish), isPork: Boolean(r.is_pork),
    kcalPerUnit: r.kcal_per_base_unit === null ? null : Number(r.kcal_per_base_unit),
    proteinPerUnit: r.protein_g_per_base_unit === null ? null : Number(r.protein_g_per_base_unit),
    carbsPerUnit: r.carbs_g_per_base_unit === null ? null : Number(r.carbs_g_per_base_unit),
    fatPerUnit: r.fat_g_per_base_unit === null ? null : Number(r.fat_g_per_base_unit),
  }]));
}
const results = [];
for (const [label, overrides] of cases) {
  const p = prefs({ ...overrides, ...(snapshot ? { storeIds: snapshot.stores.map((s) => s.id) } : {}) });
  const ingredients = shortLifeIngredients(snapshot ? ingredientsFromSnapshot(snapshot) : catalog());
  const rawOffers = snapshot ? assembleOffers(snapshot.stores, snapshot.offers,
    snapshot.fresh ? [] : ["metro"], snapshot.baseline) : { byIngredient: catalogOffers(), staleChains: [] };
  const stores = snapshot?.stores ?? [{id: "store-1", chain: "lidl", name: "Fixture", city: null}];
  const offers = withEstimates(rawOffers, ingredients, stores);
  const input = { prefs: p, startDate: snapshot?.date ?? "2026-11-02", stores, ingredients, offers };
  const started = performance.now();
  try {
    const feasibility = checkFeasibility(input);
    const allowedIds = new Set(feasibility.allowed.map((i) => i.id));
    const result = planFromLibrary({ ...input, prices: feasibility.prices, allowedIds,
      offersByIngredient: offers.byIngredient }, "reported-family");
    if (!result.ok) {
      results.push({ label, status: result.reason, problems: result.problems, elapsedMs: Math.round(performance.now() - started) });
      continue;
    }
    const grocery = finalList(result.plan, input);
    const byId = new Map(result.plan.recipes.map((r) => [r.id, r]));
    const dishes = new Set<string>();
    let eggs = 0, adjacentRepeats = 0;
    let previous = new Set<string>();
    const daily = result.plan.days.map((day) => {
      let kcal = 0, protein = 0, fat = 0, produceG = 0;
      const names = new Set<string>();
      for (const meal of day.meals) {
        const recipe = byId.get(meal.recipeId)!;
        names.add(recipe.name); dishes.add(recipe.name);
        for (const item of recipe.ingredients) {
          const ingredient = ingredients.get(item.ingredientId)!;
          const quantity = toBaseQuantity(item.quantityPerPortion, item.unit);
          kcal += quantity * (ingredient.kcalPerUnit ?? 0);
          protein += quantity * (ingredient.proteinPerUnit ?? 0);
          fat += quantity * (ingredient.fatPerUnit ?? 0);
          if (produce.has(ingredient.id)) produceG += quantity * 1000;
          if (ingredient.id === "eggs") eggs += quantity;
        }
      }
      adjacentRepeats += [...names].filter((name) => previous.has(name)).length;
      previous = names;
      return { day: day.day + 1, kcal: Math.round(kcal), proteinG: Math.round(protein),
        fatPercent: Math.round(fat * 9 / kcal * 100), produceG: Math.round(produceG),
        meals: day.meals.map((m) => byId.get(m.recipeId)!.name) };
    });
    const safetyViolations = validatePlanSafety(result.plan, ingredients, allowedIds, p).length;
    const hardChecks = {
      withinBudget: grocery.total <= p.budgetEur,
      correctDayCoverage: result.plan.days.length === p.days && new Set(result.plan.days.map((d) => d.day)).size === p.days,
      correctMealCount: result.plan.days.every((d) => d.meals.length === p.mealsPerDay),
      safe: safetyViolations === 0, completeBasket: grocery.missing.length === 0,
      freshFoodScheduled: grocery.late.length === 0,
      wholePacks: grocery.lines.every((line) => Number.isInteger(line.packs)),
      quotesValidOnShoppingDate: grocery.lines.every((line) => !line.offer.validTo || line.offer.validTo >= line.shopOn),
    };
    if (Object.values(hardChecks).some((passed) => !passed)) process.exitCode = 1;
    results.push({ label, status: "generated", budget: p.budgetEur, actualBasketEur: grocery.total,
      estimatedLines: grocery.lines.filter((l) => l.priceSource === "baseline").length,
      remainingEur: Math.round((p.budgetEur - grocery.total) * 100) / 100, days: daily.length,
      mealCount: daily.reduce((n, d) => n + d.meals.length, 0), uniqueDishes: dishes.size, adjacentRepeats,
      eggsPerAdultWeek: Math.round(eggs * 7 / p.days * 10) / 10, safetyViolations, hardChecks,
      averageProduceG: Math.round(daily.reduce((n, d) => n + d.produceG, 0) / daily.length),
      daily, notes: result.plan.notes, elapsedMs: Math.round(performance.now() - started) });
  } catch (error) {
    results.push({ label, status: "rejected", reason: error instanceof Error ? error.message : String(error),
      elapsedMs: Math.round(performance.now() - started) });
  }
}
const output = process.argv[2] ?? "planner-evaluation.json";
writeFileSync(output, JSON.stringify({ priceBasis: snapshot
  ? `Public METRO price snapshot captured ${snapshot.capturedAt}; one sample store, not a binding quote`
  : "Deterministic catalogue fixtures, not a live retail quote", store: snapshot?.stores[0],
  seed: "reported-family", nutritionBasis: "Ingredient-table adult reference portions; no micronutrient adequacy claim",
  results }, null, 2) + "\n");
console.log(`Evaluated ${results.length} scenarios; JSON written to ${output}`);

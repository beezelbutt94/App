/**
 * Reproducible local planner assessment: one menu from the recipe library per household scenario, over the fixture
 * catalogue. Usage: npx tsx scripts/planner-evaluation.ts [output.json]
 */
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { shortLifeIngredients } from "../src/board/guards.js";
import { toBaseQuantity } from "../src/domain/grocery.js";
import { auditListCoverage } from "../src/domain/groceryCoverageAudit.js";
import { householdPortions } from "../src/domain/household.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import type { Preferences } from "../src/domain/types.js";
import { planFromLibrary } from "../src/library/planner.js";
import { allowedIngredients } from "../src/planner/generate.js";
import { catalog } from "../test/catalog.js";
import { prefs } from "../test/fixtures.js";

const produce = new Set(["carrots", "cabbage", "tomatoes", "canned_tomatoes", "tomato_passata", "peppers", "spinach",
  "frozen_spinach", "frozen_peas", "frozen_mixed_veg", "zucchini", "pumpkin", "cucumbers", "lettuce", "mushrooms",
  "leeks", "apples", "bananas", "oranges"]);
const family = { adults: 2, children: 2, childrenAges: [5, 1] };
const cases: [string, Partial<Preferences>][] = [
  ["reported-family", family], ["two-adults", {}],
  ["vegetarian", { diet: "vegetarian" }], ["vegan", { diet: "vegan" }],
  ["pescatarian", { diet: "pescatarian" }], ["keto", { diet: "keto" }],
  ["low-carb", { diet: "low_carb" }], ["high-protein", { diet: "high_protein" }],
  ["gluten-free", { diet: "gluten_free" }], ["egg-allergy", { allergies: ["eggs"] }],
  ["milk-allergy", { allergies: ["milk"] }],
  ["two-weeks", { ...family, days: 14 }], ["five-meals", { ...family, mealsPerDay: 5 }],
  ["single-dinner", { mealsPerDay: 1 }],
  ["adult-calorie-target-with-children", { ...family, calorieTargetPerAdult: 1500 }],
  ["halal", { diet: "halal" }], ["month", { ...family, days: 30 }],
  ["lose-weight", { menuGoal: "lose_weight" }], ["gain-weight", { menuGoal: "gain_weight" }],
  ["low-sugar", { menuStyle: "low_sugar" }], ["high-vitamin", { menuStyle: "high_vitamin" }],
];

const results = [];
for (const [label, overrides] of cases) {
  const p = prefs(overrides);
  const ingredients = shortLifeIngredients(catalog());
  const input = { prefs: p, startDate: "2026-11-02", ingredients };
  const started = performance.now();
  try {
    const allowedIds = new Set(allowedIngredients(input).map((i) => i.id));
    const result = planFromLibrary({ ...input, allowedIds }, "reported-family");
    if (!result.ok) {
      results.push({ label, status: result.reason, problems: result.problems, elapsedMs: Math.round(performance.now() - started) });
      continue;
    }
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
      correctDayCoverage: result.plan.days.length === p.days && new Set(result.plan.days.map((d) => d.day)).size === p.days,
      correctMealCount: result.plan.days.every((d) => d.meals.length === p.mealsPerDay),
      safe: safetyViolations === 0,
      listCoversEveryDish: auditListCoverage(result.plan, ingredients, householdPortions(p), result.list).length === 0,
      freshFoodScheduled: result.list.late.length === 0,
    };
    if (Object.values(hardChecks).some((passed) => !passed)) process.exitCode = 1;
    results.push({ label, status: "generated", days: daily.length, listLines: result.list.lines.length,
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
writeFileSync(output, JSON.stringify({ basis: "Deterministic catalogue fixtures",
  seed: "reported-family", nutritionBasis: "Ingredient-table adult reference portions; no micronutrient adequacy claim",
  results }, null, 2) + "\n");
console.log(`Evaluated ${results.length} scenarios; JSON written to ${output}`);

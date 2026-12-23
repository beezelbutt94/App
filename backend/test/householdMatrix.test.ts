/**
 * Ten-household acceptance matrix for the menu planner (docs/KO_SHI_YAM_AUDIT_FOR_CLAUDE.md, P0 item 2).
 * Runs the production library planner and its ingredient list on the real catalogue, so it proves planner rules,
 * not the deployed site. Set MATRIX_OUT to a file path to write the evidence table.
 */
import { writeFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { auditListCoverage } from "../src/domain/groceryCoverageAudit.js";
import { adultCalorieTarget, householdPortions } from "../src/domain/household.js";
import { eggQuantityProblems, menuVarietyProblems } from "../src/domain/planningQuality.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import type { Preferences } from "../src/domain/types.js";
import { ALL_RECIPES, planFromLibrary } from "../src/library/planner.js";
import { PlanningError, usableIngredients } from "../src/planner/generate.js";
import { catalog, libraryInputs } from "./catalog.js";
import { prefs } from "./fixtures.js";

const CATALOG = catalog();
const START = "2026-11-09";
const MEAT_FISH = new Set(["chicken", "turkey", "pork", "beef", "mince", "fish"]);
const libraryOf = (recipeId: string) => ALL_RECIPES.find((l) => recipeId === l.id || recipeId.startsWith(`${l.id}-`));
const evidence: string[] = [];

function run(p: Preferences) {
  const inp = libraryInputs(p, START, CATALOG);
  const result = planFromLibrary(inp, "acceptance-matrix");
  if (!result.ok) throw new Error(`${result.reason}: ${result.problems.join("; ")}`);
  return { inp, plan: result.plan, list: result.list };
}

/** Rules every saved menu must meet, whatever the household. Returns the figures recorded as evidence. */
function accept(name: string, p: Preferences) {
  const { inp, plan, list } = run(p);
  const portions = householdPortions(p);
  // A complete timeframe: every day present, every day with all its meals.
  expect(plan.days.map((d) => d.day).sort((a, b) => a - b)).toEqual(Array.from({ length: p.days }, (_, i) => i));
  for (const day of plan.days) expect(day.meals, `day ${day.day}`).toHaveLength(p.mealsPerDay);
  // Diet, allergies and exclusions, checked on ingredients and recipe text.
  expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
  // The list: on time, and covering every recipe quantity.
  expect(list.late).toEqual([]);
  expect(auditListCoverage(plan, CATALOG, portions, list)).toEqual([]);
  expect(eggQuantityProblems(plan, portions)).toEqual([]);
  if (p.days >= 5) expect(menuVarietyProblems(plan)).toEqual([]);
  // Counted food is listed in whole pieces: nobody can buy 5.4 eggs.
  for (const line of list.lines) if (CATALOG.get(line.ingredientId)!.baseUnit === "pc") {
    expect(Number.isInteger(line.quantityNeeded), `${line.ingredientId}: ${line.quantityNeeded}`).toBe(true);
  }
  // Only food on a food list (the detergent-as-lemon case, #251): every line is a catalogue ingredient.
  for (const line of list.lines) expect(CATALOG.has(line.ingredientId), line.ingredientId).toBe(true);

  const used0 = plan.recipes.flatMap((r) => r.ingredients.map((x) => x.ingredientId));
  // Tofu is opt-in: a household that did not choose a plant-based diet is never served it by default (#245).
  if (p.diet === "omnivore" && !p.dietGroups?.length) expect(used0, "tofu in an omnivore menu").not.toContain("tofu");
  const used = new Set(plan.recipes.flatMap((r) => [...r.ingredients, ...(r.addOns ?? []).flatMap((a) => a.ingredients)].map((x) => x.ingredientId)));
  const mains = plan.days.flatMap((d) => d.meals.filter((m) => m.mealType === "lunch" || m.mealType === "dinner"));
  const meat = mains.filter((m) => MEAT_FISH.has(libraryOf(m.recipeId)?.protein ?? "")).length;
  // A meat-eating household is not handed a near-vegetarian week (issue #243).
  if (p.diet === "omnivore" && !p.dietGroups?.length) {
    expect(meat / mains.length, `${name}: meat or fish in ${meat} of ${mains.length} mains`).toBeGreaterThanOrEqual(0.25);
  }
  const kcal = new Map(plan.recipes.map((r) => [r.id, r.kcalPerPortion]));
  const kcalPerDay = Math.round(plan.days.reduce((sum, d) => sum + d.meals.reduce((n, m) => n + kcal.get(m.recipeId)!, 0), 0) / plan.days.length);
  evidence.push(`| ${name} | ${p.adults}+${p.children}${p.childrenAges.length ? ` (${p.childrenAges.join(", ")})` : ""} · ${p.diet} · ${p.days} d | ` +
    `PASS | ${new Set(plan.days.flatMap((d) => d.meals.map((m) => m.recipeId))).size} | ${meat}/${mains.length} | ${kcalPerDay} | ${list.lines.length} |`);
  return { plan, list, used, meat, mains: mains.length, kcalPerDay };
}

/** Everything on the list that is weighed or poured, in kilograms and litres together. */
const listWeight = (list: { lines: { baseUnit: string; quantityNeeded: number }[] }) =>
  list.lines.filter((l) => l.baseUnit !== "pc").reduce((sum, l) => sum + l.quantityNeeded, 0);

describe("ten-household acceptance matrix", { timeout: 30_000 }, () => {
  afterAll(() => {
    if (process.env.MATRIX_OUT) writeFileSync(process.env.MATRIX_OUT, evidence.join("\n") + "\n");
  });

  it("1. single adult", () => {
    accept("1 Single adult", prefs({ adults: 1 }));
  });
  it("2. two adults with favourite foods: the week is built around them", () => {
    const favourites = ["lentils", "zucchini", "hake"];
    const { plan } = accept("2 Two adults, favourite foods", prefs({ preferredIngredients: favourites }));
    const withFavourite = plan.recipes.filter((r) => r.ingredients.some((x) => favourites.includes(x.ingredientId)));
    const without = accept("2b (reference for 2)", prefs());
    evidence.pop();
    const reference = without.plan.recipes.filter((r) => r.ingredients.some((x) => favourites.includes(x.ingredientId)));
    expect(withFavourite.length, "more dishes with a favourite food than the same household gets without naming any")
      .toBeGreaterThan(reference.length);
  });
  it("3. two adults and children aged 5 and 9 (issue #243)", () => {
    const { used } = accept("3 Family, children 5 and 9", prefs({ children: 2, childrenAges: [5, 9], days: 6 }));
    expect(used.has("tofu"), "omnivores get no tofu by default (#245)").toBe(false);
  });
  it("4. two adults and children aged 1 and 5: young-child rules apply", () => {
    const { used } = accept("4 Family, children 1 and 5", prefs({ children: 2, childrenAges: [1, 5], days: 6 }));
    expect(used.has("walnuts"), "no whole nuts while a child is under 5").toBe(false);
    // Honey is only excluded before the first birthday (safety.ts); the same family with a baby gets none.
    const baby = accept("4b", prefs({ children: 2, childrenAges: [0, 5], days: 6 }));
    evidence.pop();
    expect(baby.used.has("honey") || baby.used.has("walnuts")).toBe(false);
  });
  it("5. two adults and two teenagers eat adult portions", () => {
    const teens = prefs({ children: 2, childrenAges: [14, 16], days: 6 });
    expect(householdPortions(teens)).toBe(4);
    const young = accept("3b (reference for 5)", prefs({ children: 2, childrenAges: [5, 9], days: 6 }));
    evidence.pop();
    const { list } = accept("5 Family, teens 14 and 16", teens);
    expect(listWeight(list), "bigger eaters need more food than children aged 5 and 9").toBeGreaterThan(listWeight(young.list));
  });
  it("6. larger household: three adults, three children", () => {
    accept("6 Three adults, children 4, 8, 12", prefs({ adults: 3, children: 3, childrenAges: [4, 8, 12] }));
  });
  it("7. mixed diets: one vegan adult among meat eaters", () => {
    const p = prefs({ children: 2, childrenAges: [6, 10], days: 6, dietGroups: [{ diet: "vegan", adults: 1, children: 0 }] });
    const { plan } = accept("7 Mixed diet, one vegan adult", p);
    // The shared base of every dish must suit the vegan; animal food may only arrive as an add-on for the others.
    for (const recipe of plan.recipes) for (const x of recipe.ingredients) {
      const ingredient = CATALOG.get(x.ingredientId)!;
      expect(ingredient.isAnimal || x.ingredientId === "honey", `${recipe.id}: ${x.ingredientId}`).toBe(false);
    }
  });
  it("8. declared allergen plus an excluded ingredient", () => {
    // The planner's own rules. The service does not yet serve households with an allergy at all (planner/allergyHold.ts).
    const p = prefs({ allergies: ["milk"], excludedIngredients: ["mushrooms", "onions"] });
    const { used } = accept("8 Milk allergy, no mushrooms or onions", p);
    expect(used.has("mushrooms") || used.has("onions")).toBe(false);
    expect([...used].filter((id) => CATALOG.get(id)!.allergens.includes("milk"))).toEqual([]);
  });
  it("9. restrictions that leave nothing to cook from are refused, not answered with a thin week", () => {
    const everything = [...CATALOG.values()].map((i) => i.nameEn);
    const p = prefs({ excludedIngredients: everything.slice(0, everything.length - 3) });
    let error: unknown;
    try { usableIngredients({ prefs: p, ingredients: CATALOG }); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(PlanningError);
    expect((error as PlanningError).code).toBe("no_recipes");
    // And when the ingredients are there but one meal has no dish left, the planner says so instead of leaving a gap.
    const noBreakfast = prefs({ excludedIngredients: ["oats", "eggs", "yogurt", "potatoes", "bread", "milk", "cottage cheese",
      "kashkaval", "flour", "rice", "cornmeal", "semolina", "cheese", "butter", "banana", "apples"] });
    const result = planFromLibrary(libraryInputs(noBreakfast, START, CATALOG), "acceptance-matrix");
    expect(result).toMatchObject({ ok: false, reason: "no_recipes" });
    if (!result.ok) expect(result.problems.some((problem) => problem.includes("breakfast"))).toBe(true);
    evidence.push(`| 9 Nothing left to cook from | 2+0 · omnivore · 7 d | PASS (refused: no_recipes) | — | — | — | — |`);
  });
  it("10. goal and style: a weight-loss, low-sugar week is smaller and has no added sugar", () => {
    const p = prefs({ menuGoal: "lose_weight", menuStyle: "low_sugar" });
    expect(adultCalorieTarget(p)).toBe(1800);
    const { used, kcalPerDay, plan } = accept("10 Weight loss, low sugar", p);
    const usual = accept("10b (reference for 10)", prefs());
    evidence.pop();
    expect(used.has("sugar") || used.has("honey"), "no added sugar or honey").toBe(false);
    expect(kcalPerDay).toBeLessThan(usual.kcalPerDay);
    expect(kcalPerDay).toBeGreaterThan(1500);
    expect(kcalPerDay).toBeLessThan(2000);
    expect(plan.notes.some((n) => n.includes("1800 kcal"))).toBe(true);
  });
});

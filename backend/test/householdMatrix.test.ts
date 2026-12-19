/**
 * Ten-household acceptance matrix for the menu planner (docs/KO_SHI_YAM_AUDIT_FOR_CLAUDE.md, P0 item 2).
 * Runs the production library planner and the saved-list pipeline on the test catalogue, so it proves planner
 * rules, not live prices or the deployed site. Set MATRIX_OUT to a file path to write the evidence table.
 */
import { writeFileSync } from "node:fs";
import { afterAll, describe, expect, it, vi } from "vitest";
import { auditSavedGroceryCoverage } from "../src/domain/groceryCoverageAudit.js";
import { householdPortions } from "../src/domain/household.js";
import { atHome } from "../src/domain/pantry.js";
import { eggQuantityProblems, menuVarietyProblems } from "../src/domain/planningQuality.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import type { Preferences } from "../src/domain/types.js";
import { planFromLibrary, type LibraryInputs } from "../src/library/planner.js";
import { premiumStrength } from "../src/library/budgetPolicy.js";
import { LIBRARY } from "../src/library/recipes.js";
import { checkFeasibility, finalList, PlanningError, type PlanInputs } from "../src/planner/generate.js";
import { catalog, catalogOffers, estimatedOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

// Only this acceptance matrix supplies synthetic package declarations. Production evidence is never mutated.
vi.mock("../src/domain/retailLabels.js", async (original) => {
  const actual = await original<typeof import("../src/domain/retailLabels.js")>();
  const { catalog, catalogOffers } = await import("./catalog.js");
  const { ALLERGEN_KEYWORDS } = await import("../src/domain/safety.js");
  const ingredients = catalog();
  const reviewed: import("../src/domain/retailLabels.js").PackLabel[] = [...catalogOffers()].map(([id, [offer]]) => ({
    productId: offer!.productId!, chain: offer!.chain, packName: offer!.name, packSize: offer!.packSize, ingredientId: id,
    sourceUrl: "https://www.lidl.bg/synthetic-matrix-fixture", reviewedOn: "2026-11-01", expiresOn: "2026-11-30",
    allergens: Object.fromEntries(Object.keys(ALLERGEN_KEYWORDS).map(a => [a, {
      ingredient: ingredients.get(id)!.allergens.includes(a) ? "present" : "absent", traces: "ruled_out",
    }])),
  }));
  return {...actual, REVIEWED_PACK_LABELS: reviewed};
});

const CATALOG = catalog();
const START = "2026-11-09";
const MEAT_FISH = new Set(["chicken", "turkey", "pork", "beef", "mince", "fish"]);
const libraryOf = (recipeId: string) => LIBRARY.find((l) => recipeId === l.id || recipeId.startsWith(`${l.id}-`));
const evidence: string[] = [];

function run(p: Preferences, offers = catalogOffers()) {
  const inputs: PlanInputs = { prefs: p, startDate: START, stores: [], ingredients: CATALOG, offers: { byIngredient: offers, staleChains: [] } };
  const { prices, allowed, feasibility } = checkFeasibility(inputs);
  const inp: LibraryInputs = { prefs: p, startDate: START, ingredients: CATALOG, offersByIngredient: offers, prices,
    allowedIds: new Set(allowed.map((i) => i.id)) };
  const result = planFromLibrary(inp, "acceptance-matrix");
  if (!result.ok) throw new Error(`${result.reason}: ${result.problems.join("; ")}`);
  return { inputs, inp, feasibility, plan: result.plan, grocery: finalList(result.plan, inputs) };
}

/** Rules every saved menu must meet, whatever the household. Returns the figures recorded as evidence. */
function accept(name: string, p: Preferences, offers?: ReturnType<typeof catalogOffers>) {
  const { inp, plan, grocery } = run(p, offers);
  const portions = householdPortions(p);
  // A complete timeframe: every day present, every day with all its meals.
  expect(plan.days.map((d) => d.day).sort((a, b) => a - b)).toEqual(Array.from({ length: p.days }, (_, i) => i));
  for (const day of plan.days) expect(day.meals, `day ${day.day}`).toHaveLength(p.mealsPerDay);
  // Diet, allergies and exclusions, checked on ingredients and recipe text.
  expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
  // The list: buyable, on time, inside the budget, and covering every recipe quantity.
  expect(grocery.missing).toEqual([]);
  expect(grocery.late).toEqual([]);
  expect(grocery.total).toBeLessThanOrEqual(p.budgetEur);
  expect(auditSavedGroceryCoverage(plan, CATALOG, portions, grocery, atHome(p, CATALOG))).toEqual([]);
  expect(eggQuantityProblems(plan, portions)).toEqual([]);
  // Whole packs only, except products sold by weight.
  for (const line of grocery.lines) if (!line.offer.soldByWeight) expect(Number.isInteger(line.packs), line.ingredientId).toBe(true);
  // Nothing the household already has at home is bought again.
  for (const id of p.pantry ?? []) expect(grocery.lines.map((l) => l.ingredientId)).not.toContain(id);
  if (p.days >= 5) expect(menuVarietyProblems(plan)).toEqual([]);
  // Counted food is bought in whole pieces: nobody can buy 5.4 eggs.
  for (const line of grocery.lines) if (CATALOG.get(line.ingredientId)!.baseUnit === "pc") {
    expect(Number.isInteger(line.quantityNeeded), `${line.ingredientId}: ${line.quantityNeeded}`).toBe(true);
  }
  // Only food on a food list (the detergent-as-lemon case, #251): every line is a catalogue ingredient.
  for (const line of grocery.lines) expect(CATALOG.has(line.ingredientId), line.ingredientId).toBe(true);

  const used0 = plan.recipes.flatMap((r) => r.ingredients.map((x) => x.ingredientId));
  // Tofu is opt-in: a household that did not choose a plant-based diet is never served it by default (#245).
  if (p.diet === "omnivore" && !p.dietGroups?.length) expect(used0, "tofu in an omnivore menu").not.toContain("tofu");
  const used = new Set(plan.recipes.flatMap((r) => [...r.ingredients, ...(r.addOns ?? []).flatMap((a) => a.ingredients)].map((x) => x.ingredientId)));
  const mains = plan.days.flatMap((d) => d.meals.filter((m) => m.mealType === "lunch" || m.mealType === "dinner"));
  const meat = mains.filter((m) => MEAT_FISH.has(libraryOf(m.recipeId)?.protein ?? "")).length;
  const estimated = grocery.lines.filter((l) => l.priceSource === "baseline").length;
  // A meat-eating household on a comfortable budget is not handed a near-vegetarian week (issue #243): on main
  // the cost pass replaced meat with legumes even with most of the budget unspent.
  if (p.diet === "omnivore" && !p.dietGroups?.length && premiumStrength(p) === 1) {
    expect(meat / mains.length, `${name}: meat or fish in ${meat} of ${mains.length} mains`).toBeGreaterThanOrEqual(0.25);
  }
  evidence.push(`| ${name} | ${p.adults}+${p.children}${p.childrenAges.length ? ` (${p.childrenAges.join(", ")})` : ""} · ${p.diet} · ${p.days} d · ${p.budgetEur} EUR | ` +
    `PASS | ${grocery.total.toFixed(2)} EUR (${Math.round((grocery.total / p.budgetEur) * 100)}%) | ${new Set(plan.days.flatMap((d) => d.meals.map((m) => m.recipeId))).size} | ` +
    `${meat}/${mains.length} | ${grocery.lines.length} (${estimated} estimated) |`);
  return { plan, grocery, used, meat, mains: mains.length, estimated };
}

describe("ten-household acceptance matrix", () => {
  afterAll(() => {
    if (process.env.MATRIX_OUT) writeFileSync(process.env.MATRIX_OUT, evidence.join("\n") + "\n");
  });

  it("1. single adult", () => {
    accept("1 Single adult", prefs({ adults: 1, budgetEur: 45 }));
  });
  it("2. two adults with a stocked pantry: what is at home is not bought again", () => {
    const pantry = ["sunflower_oil", "salt", "rice", "flour"];
    const { grocery, used } = accept("2 Two adults, pantry", prefs({ budgetEur: 90, pantry }));
    expect(pantry.some((id) => used.has(id)), "the menu uses something from the pantry").toBe(true);
    expect(grocery.lines.map((l) => l.ingredientId).filter((id) => pantry.includes(id))).toEqual([]);
  });
  it("3. two adults and children aged 5 and 9 on 300 EUR (issue #243)", () => {
    const { used } = accept("3 Family, children 5 and 9", prefs({ children: 2, childrenAges: [5, 9], days: 6, budgetEur: 300 }));
    expect(used.has("tofu"), "omnivores get no tofu by default (#245)").toBe(false);
  });
  it("4. two adults and children aged 1 and 5: young-child rules apply", () => {
    const { used } = accept("4 Family, children 1 and 5", prefs({ children: 2, childrenAges: [1, 5], days: 6, budgetEur: 200 }));
    expect(used.has("walnuts"), "no whole nuts while a child is under 5").toBe(false);
    // Honey is only excluded before the first birthday (safety.ts); the same family with a baby gets none.
    const baby = accept("4b", prefs({ children: 2, childrenAges: [0, 5], days: 6, budgetEur: 200 }));
    evidence.pop();
    expect(baby.used.has("honey") || baby.used.has("walnuts")).toBe(false);
  });
  it("5. two adults and two teenagers eat adult portions", () => {
    const teens = prefs({ children: 2, childrenAges: [14, 16], days: 6, budgetEur: 250 });
    expect(householdPortions(teens)).toBe(4);
    const young = accept("3b (reference for 5)", prefs({ children: 2, childrenAges: [5, 9], days: 6, budgetEur: 250 }));
    evidence.pop();
    const { grocery } = accept("5 Family, teens 14 and 16", teens);
    expect(grocery.total, "bigger eaters cost more than children aged 5 and 9").toBeGreaterThan(young.grocery.total);
  });
  it("6. larger household: three adults, three children", () => {
    accept("6 Three adults, children 4, 8, 12", prefs({ adults: 3, children: 3, childrenAges: [4, 8, 12], budgetEur: 350 }));
  });
  it("7. mixed diets: one vegan adult among meat eaters", () => {
    const p = prefs({ children: 2, childrenAges: [6, 10], days: 6, budgetEur: 250, dietGroups: [{ diet: "vegan", adults: 1, children: 0 }] });
    const { plan } = accept("7 Mixed diet, one vegan adult", p);
    // The shared base of every dish must suit the vegan; animal food may only arrive as an add-on for the others.
    for (const recipe of plan.recipes) for (const x of recipe.ingredients) {
      const ingredient = CATALOG.get(x.ingredientId)!;
      expect(ingredient.isAnimal || x.ingredientId === "honey", `${recipe.id}: ${x.ingredientId}`).toBe(false);
    }
  });
  it("8. declared allergen plus an excluded ingredient", () => {
    const p = prefs({ budgetEur: 110, allergies: ["milk"], excludedIngredients: ["mushrooms", "onions"] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(START + "T12:00:00Z"));
    const offers = new Map([...catalogOffers()].map(([id, quotes]) => [id, quotes.map(o => ({...o, soldByWeight: false}))]));
    let used: Set<string>;
    try { ({used} = accept("8 Milk allergy, no mushrooms or onions (reviewed test packs)", p, offers)); }
    finally { vi.useRealTimers(); }
    expect(used.has("mushrooms") || used.has("onions")).toBe(false);
    expect([...used].filter((id) => CATALOG.get(id)!.allergens.includes("milk"))).toEqual([]);
  });
  it("9. impossible budget is refused with the minimum that works", () => {
    const p = prefs({ children: 2, childrenAges: [5, 9], budgetEur: 15 });
    let error: unknown;
    try { run(p); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(PlanningError);
    const planning = error as PlanningError;
    expect(planning.code).toBe("budget_too_low");
    expect(Number(planning.details?.minimum_budget_eur)).toBeGreaterThan(15);
    expect(Number(planning.details?.max_days_for_budget)).toBeLessThan(7);
    evidence.push(`| 9 Impossible budget | 2+2 (5, 9) · omnivore · 7 d · 15 EUR | PASS (refused: budget_too_low, minimum ${Number(planning.details?.minimum_budget_eur).toFixed(2)} EUR, covers ${planning.details?.max_days_for_budget} d) | — | — | — | — |`);
  });
  it("10. stale store prices: estimates are used, marked, and never counted as shop prices", () => {
    // Only a handful of ingredients have this chain's own prices; everything else is a national estimate.
    const own = ["potatoes", "rice", "eggs", "milk", "chicken_thighs", "bread_white"];
    const p = prefs({ budgetEur: 120 });
    const { grocery, estimated } = accept("10 Stale prices (6 real, rest estimated)", p, estimatedOffers(own));
    expect(estimated).toBeGreaterThan(0);
    for (const line of grocery.lines) {
      if (line.priceSource === "baseline") expect(line.offer.source, line.ingredientId).toBe("baseline");
      else expect(own, line.ingredientId).toContain(line.ingredientId);
    }
  });
});

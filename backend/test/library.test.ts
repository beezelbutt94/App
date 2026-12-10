import { describe, expect, it } from "vitest";
import { mealTypesFor } from "../src/ai/agents.js";
import { ALLERGEN_KEYWORDS, exclusionReason, findAllergenWords, validatePlanSafety } from "../src/domain/safety.js";
import { buildGroceryList } from "../src/domain/grocery.js";
import { macroTotalsPerPortion } from "../src/domain/nutrition.js";
import { leftovers, type ExistingLine } from "../src/domain/swap.js";
import type { Preferences } from "../src/domain/types.js";
import { candidates, isProperMeal, librarySwap, planFromLibrary, type LibraryInputs } from "../src/library/planner.js";
import { LIBRARY } from "../src/library/recipes.js";
import { checkFeasibility, type PlanInputs } from "../src/planner/generate.js";
import { BASELINE_COVERAGE } from "./baselines.js";
import { catalog, catalogOffers, estimatedOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

const CATALOG = catalog();
const START = "2026-11-02";
const UNIT = { kg: "g", l: "ml", pc: "pc" } as const;

describe("the recipe library", () => {
  it("uses only catalog ingredients, in their base units", () => {
    expect(new Set(LIBRARY.map((r) => r.id)).size).toBe(LIBRARY.length);
    for (const r of LIBRARY) {
      expect(r.meals.length, r.id).toBeGreaterThan(0);
      expect(r.steps.bg.length, r.id).toBe(r.steps.en.length);
      expect(r.steps.bg.length, r.id).toBeGreaterThan(0);
      expect(new Set(r.ingredients.map(([id]) => id)).size, `${r.id} lists an ingredient twice`).toBe(r.ingredients.length);
      for (const [id, qty, unit] of r.ingredients) {
        const ing = CATALOG.get(id);
        expect(ing, `${r.id}: ${id}`).toBeDefined();
        expect(unit, `${r.id}: ${id}`).toBe(UNIT[ing!.baseUnit]);
        expect(qty, `${r.id}: ${id}`).toBeGreaterThan(0);
      }
    }
  });

  it("never names a food with an allergen the recipe does not contain", () => {
    const all = Object.keys(ALLERGEN_KEYWORDS);
    for (const r of LIBRARY) {
      const contains = new Set(r.ingredients.flatMap(([id]) => CATALOG.get(id)!.allergens));
      const text = [r.name.bg, r.name.en, ...r.steps.bg, ...r.steps.en].join(" \n ");
      expect(findAllergenWords(text, all.filter((a) => !contains.has(a))), r.id).toEqual([]);
    }
  });

  it("serves sensible portions", () => {
    const kcal = (r: (typeof LIBRARY)[number]) =>
      r.ingredients.reduce((s, [id, q, u]) => s + (u === "pc" ? q : q / 1000) * CATALOG.get(id)!.kcalPerUnit!, 0);
    for (const r of LIBRARY) {
      const [min, max] = r.meals.includes("lunch") || r.meals.includes("dinner") ? [250, 1100] : r.meals.includes("breakfast") ? [180, 900] : [40, 450];
      expect(kcal(r), r.id).toBeGreaterThanOrEqual(min);
      expect(kcal(r), r.id).toBeLessThanOrEqual(max);
    }
  });
});

const estimated = estimatedOffers;

function inputsFor(p: Preferences, offers = catalogOffers()): LibraryInputs {
  const planInputs: PlanInputs = { prefs: p, startDate: START, stores: [], ingredients: CATALOG,
    offers: { byIngredient: offers, staleChains: [] } };
  const { prices, allowed } = checkFeasibility(planInputs);
  return { prefs: p, startDate: START, ingredients: CATALOG, offersByIngredient: offers, prices, allowedIds: new Set(allowed.map((i) => i.id)) };
}

it("filters a household's excluded dish title before planning and swapping", () => {
  const base = prefs();
  const original = candidates(inputsFor(base), "lunch").find((c) => c.lib.id.startsWith("lib-bg-sandwich-"));
  expect(original).toBeDefined();
  const pool = candidates(inputsFor({ ...base, excludedIngredients: [original!.recipe.name] }), "lunch");
  expect(pool.length).toBeGreaterThan(0);
  expect(pool.map((c) => c.lib.id)).not.toContain(original!.lib.id);
});

describe("researched Bulgarian recipes", () => {
  const additions = LIBRARY.filter((recipe) => recipe.culinaryReference);
  it("keeps provenance, bilingual instructions and distinct ingredient profiles", () => {
    const signature = (r: (typeof LIBRARY)[number]) => r.ingredients.map(([id, amount, unit]) => `${id}:${amount}:${unit}`).sort().join(",");
    const legacy = new Set(LIBRARY.filter(r => !r.culinaryReference).map(signature));
    for (const family of ["sandwich", "pancake", "banitsa", "main"]) {
      expect(additions.some(recipe => recipe.id.startsWith(`lib-bg-${family}-`))).toBe(true);
    }
    expect(new Set(additions.map(signature)).size).toBe(additions.length);
    for (const recipe of additions) {
      expect(new URL(recipe.culinaryReference!).protocol).toBe("https:");
      expect(legacy.has(signature(recipe)), recipe.id).toBe(false);
      expect(recipe.cuisine).toBe("bulgarian");
      expect(recipe.steps.en.length).toBeGreaterThan(1);
    }
  });

  it("uses whole eggs for egg-in-the-hole toast at different calorie targets", () => {
    for (const target of [1500, 2400, 3100]) {
      const p = prefs({ adults: 1, calorieTargetPerAdult: target });
      const toast = candidates(inputsFor(p), "breakfast").find(x => x.recipe.id === "lib-bg-sandwich-egg-lyutenitsa");
      expect(toast?.recipe.ingredients.find(i => i.ingredientId === "eggs")).toMatchObject({ quantityPerPortion: 1, unit: "pc" });
    }
  });

  it("withholds pending retail labels for every declared EU allergen", () => {
    const allergens = Object.keys(ALLERGEN_KEYWORDS);
    expect(allergens).toHaveLength(14);
    for (const allergen of allergens) {
      const p = prefs({ allergies: [allergen], budgetEur: 300 });
      for (const meal of ["breakfast", "lunch", "dinner", "snack"] as const) {
        expect(candidates(inputsFor(p), meal).some(x => x.lib.retailLabelReview === "pending"), allergen).toBe(false);
      }
      for (const id of ["filo_pastry", "cinnamon"]) expect(exclusionReason(CATALOG.get(id)!, p)).toMatch(/^allergen:/);
    }
    for (const diet of ["gluten_free", "keto", "low_carb"] as const) {
      expect(exclusionReason(CATALOG.get("filo_pastry")!, prefs({ diet }))).toBeTruthy();
    }
  });
});

function planned(p: Preferences) {
  const inp = inputsFor(p);
  const result = planFromLibrary(inp);
  if (!result.ok) throw new Error(`${result.reason}: ${result.problems.join("; ")}`);
  return { inp, ...result };
}

describe("menus from the library", () => {
  it("fills every slot of an omnivore week within budget, varied and fresh", () => {
    const p = prefs({ budgetEur: 90, days: 7, mealsPerDay: 3 });
    const { inp, plan, grocery } = planned(p);
    expect(plan.days).toHaveLength(7);
    for (const d of plan.days) expect(d.meals.map((m) => m.mealType)).toEqual(mealTypesFor(3));
    expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    expect(grocery.missing).toEqual([]);
    expect(grocery.late).toEqual([]);
    expect(grocery.total).toBeLessThanOrEqual(90);
    const mains = plan.days.flatMap((d) => d.meals.filter((m) => m.mealType !== "breakfast").map((m) => m.recipeId));
    expect(new Set(mains).size).toBeGreaterThanOrEqual(8);
    for (const d of plan.days) expect(new Set(d.meals.map((m) => m.recipeId)).size).toBe(d.meals.length);
    for (let i = 1; i < plan.days.length; i++) {
      const before = new Set(plan.days[i - 1]!.meals.map((m) => m.recipeId));
      expect(plan.days[i]!.meals.filter((m) => before.has(m.recipeId)), `day ${i + 1} repeats day ${i}`).toEqual([]);
    }
    expect(plan.recipes.every((r) => r.kcalPerPortion > 0 && r.steps.length > 0)).toBe(true);
    // Portions are sized to the 2200 kcal default: each day lands near it (portion scaling is capped at x1.75).
    const kcal = new Map(plan.recipes.map((r) => [r.id, r.kcalPerPortion]));
    for (const d of plan.days) {
      const day = d.meals.reduce((s, m) => s + kcal.get(m.recipeId)!, 0);
      expect(day, `day ${d.day + 1}`).toBeGreaterThan(1700);
      expect(day, `day ${d.day + 1}`).toBeLessThan(2700);
    }
  });

  it("is deterministic", () => {
    const p = prefs({ budgetEur: 90 });
    expect(planned(p).plan).toEqual(planned(p).plan);
  });

  it.each([
    ["vegan", prefs({ diet: "vegan", budgetEur: 80 })],
    ["vegetarian, 4 meals", prefs({ diet: "vegetarian", budgetEur: 90, mealsPerDay: 4 })],
    ["pescatarian", prefs({ diet: "pescatarian", budgetEur: 100 })],
    ["halal", prefs({ diet: "halal", budgetEur: 90 })],
    ["keto", prefs({ diet: "keto", budgetEur: 200 })],
    ["strict low-carb", prefs({ diet: "low_carb", budgetEur: 150 })],
    ["gluten-free", prefs({ diet: "gluten_free", budgetEur: 90 })],
    ["milk and egg allergy", prefs({ allergies: ["milk", "eggs"], budgetEur: 90 })],
    ["toddler (no honey, no walnuts)", prefs({ children: 1, childrenAges: [0], budgetEur: 90 })],
    ["two weeks, 5 meals", prefs({ days: 14, mealsPerDay: 5, budgetEur: 260 })],
  ])("builds a safe menu: %s", (_, p) => {
    const { inp, plan, grocery } = planned(p);
    expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    expect(plan.recipes.every(r => r.cuisine === "bulgarian")).toBe(true);
    expect(new Set(plan.recipes.map(r => r.name)).size).toBe(plan.days.flatMap(d => d.meals).length);
    expect(grocery.lines.some(l => l.ingredientId === "tofu")).toBe(false);
    expect(grocery.late).toEqual([]);
    expect(grocery.total).toBeLessThanOrEqual(p.budgetEur);
    const used = plan.recipes.flatMap((r) => r.ingredients.map((x) => x.ingredientId));
    if (p.diet === "vegan") expect(used.filter((id) => CATALOG.get(id)!.isAnimal || id === "honey")).toEqual([]);
    if (p.diet === "keto") expect(used.filter((id) => ["rice", "potatoes", "pasta", "bread_white", "sugar"].includes(id))).toEqual([]);
    if (p.diet === "keto" || p.diet === "low_carb") for (const day of plan.days) {
      const carbs = day.meals.reduce((sum, m) => sum + plan.recipes.find((r) => r.id === m.recipeId)!.ingredients
        .reduce((n, i) => n + i.quantityPerPortion / (i.unit === "pc" ? 1 : 1000) * CATALOG.get(i.ingredientId)!.carbsPerUnit!, 0), 0);
      expect(carbs, `day ${day.day + 1} total carbs`).toBeLessThanOrEqual(p.diet === "keto" ? 50.01 : 130.01);
    }
    if (p.childrenAges[0] === 0) expect(used.filter((id) => id === "honey" || id === "walnuts")).toEqual([]);
  });

  it("gives meat eaters a side with a vegan's shared dish", () => {
    const p = prefs({ adults: 3, budgetEur: 120, dietGroups: [{ diet: "vegan", adults: 1, children: 0 }] });
    const { inp, plan } = planned(p);
    expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    for (const r of plan.recipes) expect(r.ingredients.filter((x) => CATALOG.get(x.ingredientId)!.isAnimal), r.id).toEqual([]);
    const sides = plan.recipes.flatMap((r) => r.addOns ?? []);
    expect(sides.length).toBeGreaterThan(0);
    expect(sides.every((a) => a.diet === "omnivore" && a.portions === 2)).toBe(true);
  });

  it("swaps a dish too expensive for the budget for cheaper ones", () => {
    const p = prefs({ budgetEur: 55 });
    const { grocery } = planned(p);
    expect(grocery.total).toBeLessThanOrEqual(55);
  });

  it.each(["request-1", "request-2", "request-3", "request-4", "request-5"])("keeps a 55 EUR menu complete with variation %s", (seed) => {
    const inp = inputsFor(prefs({ budgetEur: 55 }));
    const result = planFromLibrary(inp, seed);
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.grocery.total).toBeLessThanOrEqual(55);
    expect(result.grocery.missing).toEqual([]);
    expect(result.grocery.late).toEqual([]);
    expect(result.plan.days.every((d) => d.meals.length === 3)).toBe(true);
  });

  it("says when no library menu fits the budget", () => {
    // Past the up-front budget check (which needs a realistic budget), then squeezed: no menu can fit.
    const inp = inputsFor(prefs({ budgetEur: 200 }));
    const result = planFromLibrary({ ...inp, prefs: { ...inp.prefs, budgetEur: 20 } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("over_budget");
  });

  it("says when a meal type has no recipe the household may eat", () => {
    const offers = catalogOffers((id) => !["oats", "eggs", "yogurt", "potatoes", "bread_white", "bread_wholegrain", "milk",
      "tofu", "cottage_cheese", "kashkaval", "flour", "rice"].includes(id));
    const result = planFromLibrary(inputsFor(prefs({ budgetEur: 200 }), offers));
    expect(result).toMatchObject({ ok: false, reason: "no_recipes" });
  });

  it("plans meat on any day of the shopping week (frozen on shopping day)", () => {
    const p = prefs({ budgetEur: 120, days: 7 });
    const inp = inputsFor(p);
    const chicken = candidates(inp, "dinner").find((c) => c.lib.id === "lib-chicken-veg-pan")!;
    expect([0, 1, 2, 3, 7, 8].map(chicken.fitsDay)).toEqual([true, true, true, true, true, true]);
    const beans = candidates(inp, "dinner").find((c) => c.lib.id === "lib-bob-chorba")!;
    expect([0, 6].map(beans.fitsDay)).toEqual([true, true]);
  });
});

describe("swaps from the library", () => {
  const p = prefs({ budgetEur: 90 });
  const { inp, plan, grocery } = planned(p);
  const existing: ExistingLine[] = grocery.lines.map((l, i) => ({
    id: `g${i}`, ingredientId: l.ingredientId, trip: l.trip, packs: l.packs, packSize: l.offer.packSize, cost: l.cost,
    regularCost: l.regularCost, checked: false,
  }));
  const day = 3;
  const mealIndex = 1;
  const base = { ...inp, plan, day, mealIndex, existing, portions: 2, oldTotal: grocery.total };

  it("does not add packs merely to replace a disliked dish in a tightly allocated cart", () => {
    const result = librarySwap({ ...base, reason: "dislike_taste" });
    // New scraps contract: when all alternate recipes need additional food, explain the shortage.
    if (!result.ok) {
      expect(result.problems.some((p) => p.includes("Scraps mode") || p.includes("scraps mode"))).toBe(true);
      return;
    }
    const old = plan.recipes.find((r) => r.id === plan.days[day]!.meals[mealIndex]!.recipeId)!;
    expect(result.recipe.name).not.toBe(old.name);
    expect(result.recipe.mealType).toBe(old.mealType);
    expect(result.reconciled.total).toBeLessThanOrEqual(90);
    expect(result.reconciled.extraCost).toBeLessThanOrEqual(0.005);
    expect(validatePlanSafety(result.next, CATALOG, inp.allowedIds, p)).toEqual([]);
    expect(new Set(result.next.recipes.map((r) => r.id)).size).toBe(result.next.recipes.length);
  });

  it("checks updated exclusions against the whole menu, even if the replaced slot is unrelated", () => {
    const kept = plan.recipes.find(r => r.id === plan.days[0]!.meals[0]!.recipeId)!;
    const blocked = kept.ingredients[0]!.ingredientId;
    const result = librarySwap({ ...base, prefs: { ...p, excludedIngredients: [blocked] }, reason: "dislike_taste" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.some(problem => problem.includes("excluded_by_user"))).toBe(true);
  });

  it("never makes the list dearer when the dish was too expensive", () => {
    const result = librarySwap({ ...base, reason: "too_expensive" });
    if (result.ok) expect(result.reconciled.total).toBeLessThanOrEqual(grocery.total + 0.005);
    else expect(result.problems.length).toBeGreaterThan(0);
  });

  it("cannot waive full-day carbohydrate checks during a cart-only swap", () => {
    // An existing unrestricted week needs regeneration when the household switches to strict low-carb.
    // A one-meal swap cannot silently approve the remaining high-carbohydrate meals or use a new partial preference.
    const result = librarySwap({ ...base, prefs: { ...p, diet: "low_carb", mealsPerDay: 1 }, reason: "dislike_taste" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.some((problem) => problem.includes("130 g planning cap"))).toBe(true);
  });

  it("uses what the rest of the week leaves over", () => {
    const rest = { ...plan, days: plan.days.map((d) => (d.day !== day ? d : { ...d, meals: d.meals.filter((_, i) => i !== mealIndex) })) };
    expect(leftovers(rest, existing, CATALOG, 2).size).toBeGreaterThan(0);
  });
});

describe("thin price data (only a chain's fallback prices)", () => {
  // Production on 1 Nov: the open-data prices had expired, so each store had only its chain's baseline list.
  it.each(Object.entries(BASELINE_COVERAGE))("%s: a full, safe, varied week, gaps at an approximate price", (_, ids) => {
    for (const p of [prefs({ budgetEur: 200 }), prefs({ adults: 2, children: 2, childrenAges: [5, 1], budgetEur: 300 })]) {
      const offers = estimated(ids);
      const inp = inputsFor(p, offers);
      const result = planFromLibrary(inp);
      if (!result.ok) throw new Error(`${result.reason}: ${result.problems.join("; ")}`);
      expect(validatePlanSafety(result.plan, CATALOG, inp.allowedIds, p)).toEqual([]);
      expect(result.grocery.missing).toEqual([]);
      expect(result.grocery.late).toEqual([]);
      // What the chain does not price is still on the list, at the national estimate (labelled as approximate).
      for (const l of result.grocery.lines) if (!ids.includes(l.ingredientId)) expect(l.offer.source, l.ingredientId).toBe("baseline");
      const mains = result.plan.days.flatMap((d) => d.meals.filter((m) => m.mealType !== "breakfast").map((m) => m.recipeId));
      expect(new Set(mains).size, "distinct lunches and dinners").toBeGreaterThanOrEqual(10);
    }
  });

  it("swaps in a close substitute and leaves seasonings to the household", () => {
    const ids = BASELINE_COVERAGE.metro!;
    const inp = inputsFor(prefs({ budgetEur: 200 }), catalogOffers((id) => ids.includes(id)));
    const stew = candidates(inp, "dinner").find((c) => c.lib.id === "lib-bean-stew")!;
    expect(stew.fromHome).toEqual(["paprika"]);
    expect(stew.recipe.ingredients.map((x) => x.ingredientId)).toEqual(["dry_beans", "canned_tomatoes", "onions", "sunflower_oil", "salt"]);
    const bolognese = candidates(inp, "dinner").find((c) => c.lib.id === "lib-spaghetti-bolognese");
    expect(bolognese).toBeUndefined(); // needs beef mince, which has no stand-in
    // Minimart sells fresh tomatoes but no tinned ones: the stew uses fresh ones, with the onion from home.
    const mini = inputsFor(prefs({ budgetEur: 200 }), catalogOffers((id) => BASELINE_COVERAGE.minimart!.includes(id)));
    const miniStew = candidates(mini, "dinner").find((c) => c.lib.id === "lib-bean-stew")!;
    expect(miniStew.recipe.ingredients.map((x) => x.ingredientId)).toEqual(["dry_beans", "tomatoes", "sunflower_oil", "salt"]);
    expect(miniStew.fromHome).toEqual(["onions", "paprika"]);
    const result = planFromLibrary(inp);
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.plan.notes.some((n) => n.includes("от вкъщи"))).toBe(true);
  });

  it("plans a full week from one chain's fallback prices now that meat can be frozen", () => {
    // Before freezing was counted, fresh meat fitted only days 1-2 and this pool could not fill a varied week.
    const inp = inputsFor(prefs({ budgetEur: 200 }), catalogOffers((id) => BASELINE_COVERAGE.kaufland!.includes(id)));
    expect(planFromLibrary(inp)).toMatchObject({ ok: true });
  });
});

describe("high-protein households", () => {
  const averageProtein = (p: Preferences) => {
    const { plan } = planned(p);
    const protein = (id: string) => plan.recipes.find((r) => r.id === id)!.ingredients
      .reduce((s, x) => s + (x.unit === "pc" ? x.quantityPerPortion : x.quantityPerPortion / 1000) * CATALOG.get(x.ingredientId)!.proteinPerUnit!, 0);
    const perDay = plan.days.map((d) => d.meals.reduce((s, m) => s + protein(m.recipeId), 0));
    return { plan, average: perDay.reduce((a, b) => a + b, 0) / perDay.length };
  };

  it("gets clearly more protein than the same household eating everything", () => {
    const household = { adults: 2, children: 1, childrenAges: [8], budgetEur: 180 };
    const high = averageProtein(prefs({ ...household, diet: "high_protein" }));
    const normal = averageProtein(prefs({ ...household, diet: "omnivore" }));
    expect(high.average).toBeGreaterThanOrEqual(120);
    // Since 13 Nov 2026 an ordinary meat-eating week has meat every day (about 114 g a day here), so the gap is smaller
    // than it was; the high-protein week must still meet its own target and stay clearly above.
    expect(high.average - normal.average).toBeGreaterThan(5);
    expect(high.plan.notes.some((n) => n.includes("g протеин на възрастен на ден"))).toBe(false);
  });

  it("says how much protein a tight budget allows", () => {
    const { plan, average } = averageProtein(prefs({ adults: 2, children: 1, childrenAges: [8], budgetEur: 90, diet: "high_protein" }));
    expect(average).toBeLessThan(120);
    expect(plan.notes.find((n) => n.includes("g протеин на възрастен на ден"))).toContain(`${Math.round(average)} g`);
  });
});


describe("shopping coverage for the whole library", () => {
  it("buys enough whole packs for every recipe, including repeated servings", () => {
    const inp = inputsFor(prefs({ budgetEur: 200 }));
    for (const lib of LIBRARY.filter((l) => isProperMeal(l, l.meals[0]!))) {
      const recipeInputs = lib.ingredients.some(([id]) => id === "tofu")
        ? inputsFor(prefs({ budgetEur: 200, diet: "vegan", allowTofu: true }))
        : inp;
      const c = candidates(recipeInputs, lib.meals[0]!).find((x) => x.lib.id === lib.id);
      expect(c, lib.id).toBeDefined();
      const recipe = c!.recipe;
      // The same recipe is served twice on shopping day, to two adults each time.
      const plan = { recipes: [recipe], days: [{ day: 0, meals: [
        { mealType: recipe.mealType, recipeId: recipe.id },
        { mealType: recipe.mealType, recipeId: recipe.id },
      ] }], notes: [] };
      const grocery = buildGroceryList(plan, CATALOG, inp.offersByIngredient, 2, START, true);
      expect(grocery.missing, lib.id).toEqual([]);
      expect(grocery.late, lib.id).toEqual([]);
      for (const item of recipe.ingredients) {
        const required = item.quantityPerPortion * 4 / (item.unit === "pc" ? 1 : 1000);
        const lines = grocery.lines.filter((l) => l.ingredientId === item.ingredientId);
        expect(lines.reduce((sum, l) => sum + l.packs * l.offer.packSize, 0), `${lib.id}: ${item.ingredientId}`)
          .toBeGreaterThanOrEqual(required - 1e-9);
      }
      expect(grocery.total, lib.id).toBe(Math.round(grocery.lines.reduce((sum, l) => sum + l.cost, 0) * 100) / 100);
    }
  });
});

describe("varied and balanced weeks", () => {
  const family = prefs({ adults: 2, children: 1, childrenAges: [8], budgetEur: 120 });
  const plan = (p: Preferences, seed: string) => {
    const r = planFromLibrary(inputsFor(p), seed);
    if (!r.ok) throw new Error(`${r.reason}: ${r.problems.join("; ")}`);
    return r.plan;
  };
  const dishesOn = (pl: ReturnType<typeof plan>, day: number) =>
    new Set(pl.days[day]!.meals.map((m) => pl.recipes.find((r) => r.id === m.recipeId)!.name));

  it("never serves a dish on two days running, even as lunch one day and dinner the next", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      const pl = plan(family, seed);
      for (let d = 1; d < pl.days.length; d++) {
        const before = dishesOn(pl, d - 1);
        expect([...dishesOn(pl, d)].filter((n) => before.has(n)), `${seed} day ${d + 1}`).toEqual([]);
      }
    }
  });

  it("keeps every day within the protein and fat energy ranges", () => {
    const pl = plan(family, "macros");
    const c = CATALOG;
    for (const d of pl.days) {
      let kcal = 0, protein = 0, fat = 0;
      for (const m of d.meals) for (const x of pl.recipes.find((r) => r.id === m.recipeId)!.ingredients) {
        const i = c.get(x.ingredientId)!; const q = x.unit === "pc" ? x.quantityPerPortion : x.quantityPerPortion / 1000;
        kcal += q * i.kcalPerUnit!; protein += q * i.proteinPerUnit!; fat += q * i.fatPerUnit!;
      }
      expect(protein * 4 / kcal, `day ${d.day + 1} protein share`).toBeGreaterThanOrEqual(0.115);
      expect(fat * 9 / kcal, `day ${d.day + 1} fat share`).toBeLessThanOrEqual(0.37);
    }
  });

  it("keeps eggs to about ten per adult a week when the stores offer other protein", () => {
    const pl = plan(prefs({ adults: 2, children: 2, childrenAges: [5, 1], budgetEur: 300 }), "eggs");
    const eggs = pl.days.flatMap((d) => d.meals).reduce((sum, m) =>
      sum + pl.recipes.find((r) => r.id === m.recipeId)!.ingredients.filter((x) => x.ingredientId === "eggs")
        .reduce((n, x) => n + x.quantityPerPortion, 0), 0);
    expect(eggs).toBeLessThanOrEqual(10);
  });

  it("gives a different week on each generation for the same household", () => {
    const weeks = ["g1", "g2", "g3"].map((seed) => {
      const pl = plan(family, seed);
      return new Set(pl.days.flatMap((d) => d.meals.map((m) => pl.recipes.find((r) => r.id === m.recipeId)!.name)));
    });
    for (let a = 0; a < weeks.length; a++) for (let b = a + 1; b < weeks.length; b++) {
      const shared = [...weeks[a]!].filter((n) => weeks[b]!.has(n)).length;
      expect(shared / new Set([...weeks[a]!, ...weeks[b]!]).size).toBeLessThan(0.6);
    }
  });
});

describe("variety with real-world thin coverage (METRO's open data)", () => {
  const FILLER = ["lib-eggs-potatoes-pan", "lib-peas-eggs", "lib-potato-omelette", "lib-tomato-egg-toast", "lib-savory-oats-egg",
    "lib-chicken-rice-pan", "lib-rice-peas-carrots"];
  it("draws on the whole library and differs between generations", () => {
    const p = prefs({ adults: 2, children: 2, childrenAges: [5, 1], budgetEur: 300 });
    const inp = inputsFor(p, estimated(BASELINE_COVERAGE.metro!));
    expect(candidates(inp, "lunch").length).toBeGreaterThanOrEqual(50);
    expect(candidates(inp, "breakfast").length).toBeGreaterThanOrEqual(20);
    const weeks = ["menu-a", "menu-b", "menu-c"].map((seed) => {
      const r = planFromLibrary(inp, seed);
      if (!r.ok) throw new Error(r.problems.join("; "));
      return new Set(r.plan.days.flatMap((d) => d.meals.map((m) => m.recipeId.replace(/-(breakfast|lunch|dinner|snack)$/, ""))));
    });
    for (const w of weeks) for (const id of FILLER) expect(w.has(id), id).toBe(false);
    const jaccard = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length / new Set([...a, ...b]).size;
    expect(jaccard(weeks[0]!, weeks[1]!)).toBeLessThan(0.5);
    expect(jaccard(weeks[1]!, weeks[2]!)).toBeLessThan(0.5);
  });
});

describe("meat-eating households and real meals (user report, 13 Nov 2026)", () => {
  const LAND_MEAT = new Set(["chicken", "turkey", "pork", "beef", "mince"]);
  const proteinOf = (name: string) => LIBRARY.find((l) => l.name.bg === name)?.protein;
  for (const [label, p] of [
    ["two adults, 300 EUR, 6 days", prefs({ adults: 2, budgetEur: 300, days: 6 })],
    ["family 2+2, 300 EUR, 7 days", prefs({ adults: 2, children: 2, childrenAges: [9, 6], budgetEur: 300, days: 7 })],
  ] as const) {
    it(`puts meat on the table every day: ${label}`, () => {
      const { plan } = planned(p);
      for (const day of plan.days) {
        const mains = day.meals.filter((m) => m.mealType === "lunch" || m.mealType === "dinner")
          .map((m) => plan.recipes.find((r) => r.id === m.recipeId)!.name);
        expect(mains.some((n) => LAND_MEAT.has(proteinOf(n) ?? "")), `day ${day.day + 1}: ${mains.join(", ")}`).toBe(true);
      }
    });
  }
  it("never serves a single item as a meal", () => {
    const { plan } = planned(prefs({ adults: 2, budgetEur: 300, days: 7, mealsPerDay: 4 }));
    for (const r of plan.recipes) expect(r.ingredients.length, r.name).toBeGreaterThanOrEqual(2);
  });
});

describe("a comfortable budget never breaks a diet", () => {
  // The preference for better proteins (budgetPolicy.ts) once pushed a keto week over its carbohydrate cap.
  it.each(["keto", "low_carb", "vegan", "gluten_free", "high_protein"] as const)("plans %s at 400 EUR", (diet) => {
    const p = prefs({ diet, budgetEur: 400 });
    const { inp, plan, grocery } = planned(p);
    expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    expect(grocery.total).toBeLessThanOrEqual(p.budgetEur);
  });
});

it("keeps seven distinct keto days within budget without leeks or pickles in the stores", () => {
  const p = prefs({ adults: 2, days: 7, diet: "keto", budgetEur: 150 });
  const offers = catalogOffers(id => id !== "leeks" && id !== "pickles");
  const inp = { ...inputsFor(p, offers), startDate: "2026-12-06" };
  const result = planFromLibrary(inp, "dec6-local-audit-001");
  if (!result.ok) throw new Error(result.problems.join("\n"));
  expect(result.grocery.total).toBeLessThanOrEqual(150);
  expect(result.grocery.late).toEqual([]);
  expect(result.grocery.missing).toEqual([]);
  expect(new Set(result.plan.recipes.map(r => r.name)).size).toBe(21);
  const byId = new Map(result.plan.recipes.map(r => [r.id, r]));
  for (const day of result.plan.days) {
    const grams = day.meals.reduce((sum, m) =>
      sum + macroTotalsPerPortion(byId.get(m.recipeId)!, inp.ingredients)!.carbs_g, 0);
    expect(grams).toBeLessThanOrEqual(50);
  }
});

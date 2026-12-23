import { describe, expect, it } from "vitest";
import { mealTypesFor } from "../src/ai/agents.js";
import { ALLERGEN_KEYWORDS, exclusionReason, findAllergenWords, validatePlanSafety } from "../src/domain/safety.js";
import { buildIngredientList, SAME_WRITTEN_AMOUNT } from "../src/domain/grocery.js";
import { menuPortions } from "../src/domain/household.js";
import { excessiveProduceProblems } from "../src/domain/produceQuantity.js";
import { shortLifeIngredients } from "../src/board/guards.js";
import { applySwap, type ExistingLine } from "../src/domain/swap.js";
import { difficultyRank } from "../src/domain/culinary.js";
import type { Preferences } from "../src/domain/types.js";
import { ALL_RECIPES, candidates, isProperMeal, librarySwap, planFromLibrary, type LibraryInputs } from "../src/library/planner.js";
import { LIBRARY } from "../src/library/recipes.js";
import { allowedIngredients } from "../src/planner/generate.js";
import { catalog, libraryInputs } from "./catalog.js";
import { prefs } from "./fixtures.js";

const CATALOG = catalog();
const START = "2026-11-02";
// These suites plan whole weeks, several per test. Some needed 5.4 s on a CI machine: more than the 5 s default,
// so they get the same room as the other whole-week tests.
const WEEK_TIMEOUT = 30_000;
const UNIT = { kg: "g", l: "ml", pc: "pc" } as const;

describe("the recipe library", () => {
  it("uses only catalog ingredients, in their base units", () => {
    // Every recipe a menu can be built from: the cooked dishes and the quick plates put together from ready products.
    expect(new Set(ALL_RECIPES.map((r) => r.id)).size).toBe(ALL_RECIPES.length);
    for (const r of ALL_RECIPES) {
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
    for (const r of ALL_RECIPES) {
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

/** What the planner is given for one household. `inCatalogue` leaves ingredients out of the catalogue altogether. */
function inputsFor(p: Preferences, inCatalogue: (id: string) => boolean = () => true): LibraryInputs {
  const ingredients = new Map([...CATALOG].filter(([id]) => inCatalogue(id)));
  return { prefs: p, startDate: START, ingredients, allowedIds: new Set(allowedIngredients({ prefs: p, ingredients }).map((i) => i.id)) };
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

  it("proposes a semolina recipe only when its grain is in the catalogue", () => {
    const p = prefs({ adults: 1 });
    for (const [ingredient, recipe] of [["cornmeal", "lib-bg-kachamak-sirene"], ["wheat_semolina", "lib-bg-mlyako-s-gris"]]) {
      expect(candidates(inputsFor(p), "breakfast").some(c => c.lib.id === recipe)).toBe(true);
      const withoutGrain = inputsFor(p, id => id !== ingredient);
      expect(candidates(withoutGrain, "breakfast").some(c => c.lib.id === recipe)).toBe(false);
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
      const p = prefs({ allergies: [allergen] });
      for (const meal of ["breakfast", "lunch", "dinner", "snack"] as const) {
        expect(candidates(inputsFor(p), meal).some(x => x.lib.retailLabelReview === "pending"), allergen).toBe(false);
      }
      for (const id of ["filo_pastry", "cinnamon", "cornmeal", "wheat_semolina"]) expect(exclusionReason(CATALOG.get(id)!, p)).toMatch(/^allergen:/);
    }
    for (const diet of ["gluten_free", "keto", "low_carb"] as const) {
      for (const id of ["filo_pastry", "cornmeal", "wheat_semolina"]) {
        expect(exclusionReason(CATALOG.get(id)!, prefs({ diet })), id).toBeTruthy();
      }
    }
  });
});

function planned(p: Preferences) {
  const inp = inputsFor(p);
  const result = planFromLibrary(inp);
  if (!result.ok) throw new Error(`${result.reason}: ${result.problems.join("; ")}`);
  return { inp, ...result };
}

describe("menus from the library", { timeout: WEEK_TIMEOUT }, () => {
  it("fills every slot of an omnivore week, varied and fresh", () => {
    const p = prefs({ days: 7, mealsPerDay: 3 });
    const { inp, plan, list } = planned(p);
    expect(plan.days).toHaveLength(7);
    for (const d of plan.days) expect(d.meals.map((m) => m.mealType)).toEqual(mealTypesFor(3));
    expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    expect(list.late).toEqual([]);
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

  it("lists every ingredient of the week with its amount, and nothing about products or prices", () => {
    const { plan, list } = planned(prefs());
    const used = new Set(plan.recipes.flatMap((r) => [...r.ingredients, ...(r.addOns ?? []).flatMap((a) => a.ingredients)].map((x) => x.ingredientId)));
    expect(new Set(list.lines.map((l) => l.ingredientId))).toEqual(used);
    for (const line of list.lines) {
      expect(Object.keys(line).sort(), line.ingredientId)
        .toEqual(expect.arrayContaining(["baseUnit", "cookBy", "ingredientId", "quantityNeeded", "risk", "shopOn", "trip"]));
      expect(Object.keys(line).filter((k) => !["baseUnit", "cookBy", "freezeBy", "ingredientId", "quantityNeeded", "risk", "shopOn", "trip"].includes(k)))
        .toEqual([]);
      expect(line.quantityNeeded, line.ingredientId).toBeGreaterThan(0);
    }
  });

  it("is deterministic", () => {
    const p = prefs();
    expect(planned(p).plan).toEqual(planned(p).plan);
  });

  it.each([
    ["vegan", prefs({ diet: "vegan" })],
    ["vegetarian, 4 meals", prefs({ diet: "vegetarian", mealsPerDay: 4 })],
    ["pescatarian", prefs({ diet: "pescatarian" })],
    ["halal", prefs({ diet: "halal" })],
    ["keto", prefs({ diet: "keto" })],
    ["strict low-carb", prefs({ diet: "low_carb" })],
    ["gluten-free", prefs({ diet: "gluten_free" })],
    ["high protein", prefs({ diet: "high_protein" })],
    ["milk and egg allergy", prefs({ allergies: ["milk", "eggs"] })],
    ["toddler (no honey, no walnuts)", prefs({ children: 1, childrenAges: [0] })],
    ["two weeks, 5 meals", prefs({ days: 14, mealsPerDay: 5 })],
  ])("builds a safe menu: %s", (_, p) => {
    const { inp, plan, list } = planned(p);
    expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    expect(list.late).toEqual([]);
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
    const p = prefs({ adults: 3, dietGroups: [{ diet: "vegan", adults: 1, children: 0 }] });
    const { inp, plan } = planned(p);
    expect(validatePlanSafety(plan, CATALOG, inp.allowedIds, p)).toEqual([]);
    for (const r of plan.recipes) expect(r.ingredients.filter((x) => CATALOG.get(x.ingredientId)!.isAnimal), r.id).toEqual([]);
    const sides = plan.recipes.flatMap((r) => r.addOns ?? []);
    expect(sides.length).toBeGreaterThan(0);
    expect(sides.every((a) => a.diet === "omnivore" && a.portions === 2)).toBe(true);
  });

  it.each(["request-1", "request-2", "request-3", "request-4", "request-5"])("keeps a menu complete with variation %s", (seed) => {
    const result = planFromLibrary(inputsFor(prefs()), seed);
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.list.late).toEqual([]);
    expect(result.plan.days).toHaveLength(7);
    expect(result.plan.days.every((d) => d.meals.length === 3)).toBe(true);
  });

  it("says when a meal type has no recipe the household may eat", () => {
    const gone = ["oats", "eggs", "yogurt", "potatoes", "bread_white", "bread_wholegrain", "milk",
      "tofu", "cottage_cheese", "kashkaval", "flour", "rice", "cornmeal", "wheat_semolina"];
    const result = planFromLibrary(inputsFor(prefs(), (id) => !gone.includes(id)));
    expect(result).toMatchObject({ ok: false, reason: "no_recipes" });
  });

  it("plans meat on any day of the shopping week (frozen on shopping day)", () => {
    const p = prefs({ days: 7 });
    const inp = inputsFor(p);
    const chicken = candidates(inp, "dinner").find((c) => c.lib.id === "lib-chicken-veg-pan")!;
    expect([0, 1, 2, 3, 7, 8].map(chicken.fitsDay)).toEqual([true, true, true, true, true, true]);
    const beans = candidates(inp, "dinner").find((c) => c.lib.id === "lib-bob-chorba")!;
    expect([0, 6].map(beans.fitsDay)).toEqual([true, true]);
  });
});

describe("swaps from the library", { timeout: WEEK_TIMEOUT }, () => {
  const p = prefs();
  const { inp, plan, list } = planned(p);
  const existing: ExistingLine[] = list.lines.map((l, i) => ({
    id: `g${i}`, ingredientId: l.ingredientId, trip: l.trip, quantity: l.quantityNeeded, checked: false,
  }));
  const day = 3;
  const mealIndex = 1;
  const base = { ...inp, plan, day, mealIndex, existing, portions: 2 };
  const old = plan.recipes.find((r) => r.id === plan.days[day]!.meals[mealIndex]!.recipeId)!;

  it.each(["dislike_taste", "too_expensive"] as const)("replaces the dish with another one of the same meal (%s)", (reason) => {
    const result = librarySwap({ ...base, reason });
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(result.recipe.name).not.toBe(old.name);
    expect(result.recipe.mealType).toBe(old.mealType);
    expect(validatePlanSafety(result.next, CATALOG, inp.allowedIds, p)).toEqual([]);
    expect(new Set(result.next.recipes.map((r) => r.id)).size).toBe(result.next.recipes.length);
    // The list follows the menu: what the new dish needs is on it, and no line is both kept and replaced.
    const { keep, change, add, drop } = result.reconciled;
    const onList = new Set([...keep, ...change.map((c) => c.line), ...add].map((l) => l.ingredientId));
    for (const item of result.recipe.ingredients) expect(onList.has(item.ingredientId), item.ingredientId).toBe(true);
    const dropped = new Set(drop.map((l) => l.id));
    const rewritten = new Set(change.map((c) => c.id));
    expect(keep.filter((l) => dropped.has(l.id) || rewritten.has(l.id))).toEqual([]);
    expect(change.filter((c) => dropped.has(c.id))).toEqual([]);
    // A line that changes keeps its place; a new line is only for an ingredient that had none.
    const had = new Set(existing.map((l) => `${l.ingredientId}:${l.trip}`));
    expect(add.filter((l) => had.has(`${l.ingredientId}:${l.trip}`))).toEqual([]);
  });

  it("does not offer a dish the household already turned down for this meal", () => {
    const first = librarySwap({ ...base, reason: "dislike_taste" });
    if (!first.ok) throw new Error(first.problems.join("; "));
    const second = librarySwap({ ...base, reason: "dislike_taste", rejectedNames: [first.recipe.name] });
    if (!second.ok) throw new Error(second.problems.join("; "));
    expect(second.recipe.name).not.toBe(first.recipe.name);
    expect(second.recipe.name).not.toBe(old.name);
  });

  it("gives an easier dish when the old one was too difficult", () => {
    // A dinner that takes some skill is put on day 4, then rejected as too difficult.
    const hard = candidates(inp, "dinner").find((c) => c.recipe.difficulty !== "novice" && c.fitsDay(day)
      && !plan.recipes.some((r) => r.name === c.recipe.name));
    expect(hard, "the library has a dinner above novice level").toBeDefined();
    const dinner = plan.days[day]!.meals.findIndex((m) => m.mealType === "dinner");
    const withHard = applySwap(plan, day, dinner, { ...hard!.recipe, id: "hard-dinner" });
    const result = librarySwap({ ...base, plan: withHard, mealIndex: dinner, reason: "too_difficult" });
    if (!result.ok) throw new Error(result.problems.join("; "));
    expect(difficultyRank(result.recipe.difficulty)).toBeLessThan(difficultyRank(hard!.recipe.difficulty));
  });

  it("cannot waive full-day carbohydrate checks during a swap", () => {
    // An existing unrestricted week needs regeneration when the household switches to strict low-carb.
    // A one-meal swap cannot silently approve the remaining high-carbohydrate meals or use a new partial preference.
    const result = librarySwap({ ...base, prefs: { ...p, diet: "low_carb", mealsPerDay: 1 }, reason: "dislike_taste" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.some((problem) => problem.includes("130 g planning cap"))).toBe(true);
  });
});

describe("high-protein households", { timeout: WEEK_TIMEOUT }, () => {
  const averageProtein = (p: Preferences) => {
    const { plan } = planned(p);
    const protein = (id: string) => plan.recipes.find((r) => r.id === id)!.ingredients
      .reduce((s, x) => s + (x.unit === "pc" ? x.quantityPerPortion : x.quantityPerPortion / 1000) * CATALOG.get(x.ingredientId)!.proteinPerUnit!, 0);
    const perDay = plan.days.map((d) => d.meals.reduce((s, m) => s + protein(m.recipeId), 0));
    return { plan, average: perDay.reduce((a, b) => a + b, 0) / perDay.length };
  };

  it("gets clearly more protein than the same household eating everything", () => {
    const household = { adults: 2, children: 1, childrenAges: [8] };
    const high = averageProtein(prefs({ ...household, diet: "high_protein" }));
    const normal = averageProtein(prefs({ ...household, diet: "omnivore" }));
    expect(high.average).toBeGreaterThanOrEqual(120);
    // Since 13 Nov 2026 an ordinary meat-eating week has meat every day (about 114 g a day here), so the gap is smaller
    // than it was; the high-protein week must still meet its own target and stay clearly above.
    expect(high.average - normal.average).toBeGreaterThan(5);
    expect(high.plan.notes.some((n) => n.includes("g протеин на възрастен на ден"))).toBe(false);
  });

  it("says how much protein a small calorie target allows", () => {
    // 1500 kcal a day leaves no room for 120 g of protein: the menu says what it reached instead of promising it.
    const { plan, average } = averageProtein(prefs({ diet: "high_protein", calorieTargetPerAdult: 1500 }));
    expect(average).toBeLessThan(120);
    expect(plan.notes.find((n) => n.includes("g протеин на възрастен на ден"))).toContain(`${Math.round(average)} g`);
  });
});


describe("list coverage for the whole library", { timeout: WEEK_TIMEOUT }, () => {
  it("lists enough of every ingredient for every recipe, including repeated servings", () => {
    const inp = inputsFor(prefs());
    for (const lib of LIBRARY.filter((l) => isProperMeal(l, l.meals[0]!))) {
      const recipeInputs = lib.ingredients.some(([id]) => id === "tofu")
        ? inputsFor(prefs({ diet: "vegan", allowTofu: true }))
        : inp;
      const c = candidates(recipeInputs, lib.meals[0]!).find((x) => x.lib.id === lib.id);
      expect(c, lib.id).toBeDefined();
      const recipe = c!.recipe;
      // The same recipe is served twice on shopping day, to two adults each time.
      const plan = { recipes: [recipe], days: [{ day: 0, meals: [
        { mealType: recipe.mealType, recipeId: recipe.id },
        { mealType: recipe.mealType, recipeId: recipe.id },
      ] }], notes: [] };
      const list = buildIngredientList(plan, CATALOG, 2, START);
      expect(list.late, lib.id).toEqual([]);
      expect(new Set(list.lines.map((l) => l.ingredientId)).size, `${lib.id}: one line per ingredient`).toBe(list.lines.length);
      for (const item of recipe.ingredients) {
        const required = item.quantityPerPortion * 4 / (item.unit === "pc" ? 1 : 1000);
        const lines = list.lines.filter((l) => l.ingredientId === item.ingredientId);
        expect(lines.reduce((sum, l) => sum + l.quantityNeeded, 0), `${lib.id}: ${item.ingredientId}`)
          .toBeGreaterThanOrEqual(required - SAME_WRITTEN_AMOUNT - 1e-9);
      }
    }
  });
});

describe("more of one vegetable than a household gets through", { timeout: WEEK_TIMEOUT }, () => {
  it("tries another choice of dishes and does not hand such a menu on", () => {
    // Of 1,425 households tried, the three whose first choice of dishes for this menu id needed too many carrots.
    const ingredients = shortLifeIngredients(catalog());
    for (const [seed, household] of [
      ["m-385", prefs({ diet: "vegan", days: 1, mealsPerDay: 5, adults: 2, children: 2, childrenAges: [4, 9] })],
      ["m-387", prefs({ diet: "vegan", days: 1, mealsPerDay: 5, adults: 2, children: 1, childrenAges: [0], childrenMonths: [8] })],
      ["m-452", prefs({ diet: "vegan", days: 3, mealsPerDay: 5, adults: 2, children: 1, childrenAges: [1], childrenMonths: [3] })],
    ] as const) {
      const made = planFromLibrary(libraryInputs(household, "2026-12-21", ingredients), seed);
      if (!made.ok) throw new Error(`${seed}: ${made.problems.join("; ")}`);
      expect(excessiveProduceProblems(made.plan, menuPortions(household)), seed).toEqual([]);
      expect(made.plan.days.length, seed).toBe(household.days);
    }
  });
});

describe("varied and balanced weeks", { timeout: WEEK_TIMEOUT }, () => {
  const family = prefs({ adults: 2, children: 1, childrenAges: [8] });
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

  it("keeps eggs to about ten per adult a week when the household eats other protein", () => {
    const pl = plan(prefs({ adults: 2, children: 2, childrenAges: [5, 1] }), "eggs");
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

describe("variety for a family with small children", { timeout: WEEK_TIMEOUT }, () => {
  it("draws on the whole library and differs between generations", () => {
    const p = prefs({ adults: 2, children: 2, childrenAges: [5, 1] });
    const inp = inputsFor(p);
    expect(candidates(inp, "lunch").length).toBeGreaterThanOrEqual(50);
    expect(candidates(inp, "breakfast").length).toBeGreaterThanOrEqual(20);
    const weeks = ["menu-a", "menu-b", "menu-c"].map((seed) => {
      const r = planFromLibrary(inp, seed);
      if (!r.ok) throw new Error(r.problems.join("; "));
      return new Set(r.plan.days.flatMap((d) => d.meals.map((m) => m.recipeId.replace(/-(breakfast|lunch|dinner|snack)$/, ""))));
    });
    const jaccard = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length / new Set([...a, ...b]).size;
    expect(jaccard(weeks[0]!, weeks[1]!)).toBeLessThan(0.5);
    expect(jaccard(weeks[1]!, weeks[2]!)).toBeLessThan(0.5);
  });
});

describe("meat-eating households and real meals (user report, 13 Nov 2026)", { timeout: WEEK_TIMEOUT }, () => {
  const LAND_MEAT = new Set(["chicken", "turkey", "pork", "beef", "mince"]);
  const proteinOf = (name: string) => ALL_RECIPES.find((l) => l.name.bg === name)?.protein;
  for (const [label, p] of [
    ["two adults, 6 days", prefs({ adults: 2, days: 6 })],
    ["family 2+2, 7 days", prefs({ adults: 2, children: 2, childrenAges: [9, 6], days: 7 })],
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
    const { plan } = planned(prefs({ adults: 2, days: 7, mealsPerDay: 4 }));
    for (const r of plan.recipes) expect(r.ingredients.length, r.name).toBeGreaterThanOrEqual(2);
  });
});

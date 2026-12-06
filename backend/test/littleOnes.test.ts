import { describe, expect, it } from "vitest";
import { buildGroceryList, computeNeeds } from "../src/domain/grocery.js";
import { auditSavedGroceryCoverage } from "../src/domain/groceryCoverageAudit.js";
import { childProfiles, childStage, householdPortions } from "../src/domain/household.js";
import { ALLERGEN_KEYWORDS, findAllergenWords } from "../src/domain/safety.js";
import { planFromStored, type StoredPlan } from "../src/domain/swap.js";
import type { Preferences } from "../src/domain/types.js";
import { littleGroups, littleMealTypes, littleMenuProblems, littleMenus, type LittleInputs } from "../src/library/littlePlanner.js";
import { BABY_FORBIDDEN, LITTLE_FORBIDDEN, LITTLE_RECIPES } from "../src/library/littleRecipes.js";
import { planFromLibrary, type LibraryInputs } from "../src/library/planner.js";
import { checkFeasibility, storedRecipe, type PlanInputs } from "../src/planner/generate.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

const CATALOG = catalog();
const START = "2026-11-02";
const UNIT = { kg: "g", l: "ml", pc: "pc" } as const;

function inputsFor(p: Preferences): LibraryInputs {
  const offers = catalogOffers();
  const inputs = { prefs: p, startDate: START, stores: [{ id: "store-1", chain: "lidl", name: "Store", city: null }],
    ingredients: CATALOG, offers: { byIngredient: offers, staleChains: [] } } as unknown as PlanInputs;
  const { prices, allowed } = checkFeasibility(inputs);
  return { prefs: p, startDate: START, ingredients: CATALOG, offersByIngredient: offers, prices, allowedIds: new Set(allowed.map((i) => i.id)) };
}
const little = (p: Preferences, seed = "s") => littleMenus(inputsFor(p) as LittleInputs, seed);

describe("child stages", () => {
  it("decides how a child eats from its age", () => {
    expect(childStage(0, 3)).toBe("milk_only");
    expect(childStage(0, 5)).toBe("milk_only");
    expect(childStage(0, 6)).toBe("baby");
    expect(childStage(0, 11)).toBe("baby");
    expect(childStage(1, 0)).toBe("toddler");
    expect(childStage(2, 11)).toBe("toddler");
    expect(childStage(3, 0)).toBe("child");
    expect(childStage(12)).toBe("child");
  });

  it("plans nothing solid for a baby whose months are unknown", () => {
    expect(childStage(0)).toBe("milk_only");
    expect(childStage(0, null)).toBe("milk_only");
    expect(childProfiles({ children: 1, childrenAges: [0], childrenMonths: [-1] })[0]!.stage).toBe("milk_only");
    expect(childProfiles({ children: 1, childrenAges: [0] })[0]!.stage).toBe("milk_only");
  });

  it("gives children under three no share of the family dishes", () => {
    expect(householdPortions({ adults: 2, children: 1, childrenAges: [0] })).toBe(2);
    expect(householdPortions({ adults: 2, children: 2, childrenAges: [1, 2] })).toBe(2);
    expect(householdPortions({ adults: 2, children: 2, childrenAges: [2, 3] })).toBe(2.4);
    expect(householdPortions({ adults: 2, children: 3, childrenAges: [0, 5, 9] })).toBe(3.4);
  });
});

describe("the baby and toddler recipe library", () => {
  it("uses only catalog ingredients, in their base units, and nothing unsuitable for the age", () => {
    expect(new Set(LITTLE_RECIPES.map((r) => r.id)).size).toBe(LITTLE_RECIPES.length);
    for (const r of LITTLE_RECIPES) {
      expect(r.meals.length, r.id).toBeGreaterThan(0);
      expect(r.steps.bg.length, r.id).toBe(r.steps.en.length);
      expect(r.fromMonths, r.id).toBeGreaterThanOrEqual(r.stage === "baby" ? 6 : 12);
      expect(r.fromMonths, r.id).toBeLessThan(r.stage === "baby" ? 12 : 36);
      expect(new Set(r.ingredients.map(([id]) => id)).size, r.id).toBe(r.ingredients.length);
      for (const [id, qty, unit] of r.ingredients) {
        const ing = CATALOG.get(id);
        expect(ing, `${r.id}: ${id}`).toBeDefined();
        expect(unit, `${r.id}: ${id}`).toBe(UNIT[ing!.baseUnit]);
        expect(qty, `${r.id}: ${id}`).toBeGreaterThan(0);
        expect(LITTLE_FORBIDDEN.has(id), `${r.id}: ${id}`).toBe(false);
        if (r.stage === "baby") expect(BABY_FORBIDDEN.has(id), `${r.id}: ${id}`).toBe(false);
      }
    }
  });

  it("never names a food with an allergen the recipe does not contain", () => {
    const all = Object.keys(ALLERGEN_KEYWORDS);
    for (const r of LITTLE_RECIPES) {
      const contains = new Set(r.ingredients.flatMap(([id]) => CATALOG.get(id)!.allergens));
      const text = [r.name.bg, r.name.en, ...r.steps.bg, ...r.steps.en].join(" \n ");
      expect(findAllergenWords(text, all.filter((a) => !contains.has(a))), r.id).toEqual([]);
    }
  });

  it("serves child-sized portions", () => {
    for (const r of LITTLE_RECIPES) {
      const grams = r.ingredients.reduce((s, [id, q, u]) => s + (u === "pc" ? q * 55 : q), 0);
      const [min, max] = r.stage === "baby" ? [60, 220] : r.meals.includes("snack") ? [40, 200] : [80, 330];
      expect(grams, r.id).toBeGreaterThanOrEqual(min);
      expect(grams, r.id).toBeLessThanOrEqual(max);
    }
  });

  it("has enough recipes of every kind for a varied week", () => {
    const count = (stage: string, meal: string, months: number) =>
      LITTLE_RECIPES.filter((r) => r.stage === stage && r.fromMonths <= months && r.meals.includes(meal as never)).length;
    expect(count("baby", "breakfast", 6)).toBeGreaterThanOrEqual(5);
    expect(count("baby", "lunch", 6)).toBeGreaterThanOrEqual(4);
    expect(count("baby", "lunch", 9)).toBeGreaterThanOrEqual(10);
    expect(count("toddler", "breakfast", 12)).toBeGreaterThanOrEqual(8);
    expect(count("toddler", "lunch", 12)).toBeGreaterThanOrEqual(12);
    expect(count("toddler", "snack", 12)).toBeGreaterThanOrEqual(4);
  });
});

describe("menus for babies and toddlers", () => {
  it("plans nothing for a baby under six months and says why", () => {
    const p = prefs({ children: 1, childrenAges: [0], childrenMonths: [3], budgetEur: 150 });
    const result = little(p);
    expect(result.menus).toEqual([]);
    expect(result.notes.join(" ")).toContain("под 6 месеца");
    expect(littleGroups(p)).toEqual([]);
  });

  it("gives a 6-8 month old two meals a day from recipes for that age only", () => {
    const p = prefs({ children: 1, childrenAges: [0], childrenMonths: [6], budgetEur: 150 });
    const [menu] = little(p).menus;
    expect(menu!.stage).toBe("baby");
    expect(menu!.children).toBe(1);
    expect(menu!.days).toHaveLength(7);
    for (const day of menu!.days) expect(day.meals.map((m) => m.mealType)).toEqual(["breakfast", "lunch"]);
    const library = new Map(LITTLE_RECIPES.map((r) => [r.id, r]));
    for (const r of menu!.recipes) {
      expect(library.get(r.id)!.stage).toBe("baby");
      expect(library.get(r.id)!.fromMonths).toBeLessThanOrEqual(6);
    }
    expect(littleMenuProblems([menu!], CATALOG, p)).toEqual([]);
  });

  it("gives a 9-11 month old three meals and a toddler three meals and a snack", () => {
    expect(littleMealTypes({ stage: "baby", fromMonths: 9 })).toEqual(["breakfast", "lunch", "dinner"]);
    const p = prefs({ children: 2, childrenAges: [0, 2], childrenMonths: [10, 0], budgetEur: 200, mealsPerDay: 1 });
    const menus = little(p).menus;
    expect(menus.map((m) => m.stage)).toEqual(["baby", "toddler"]);
    // The adults plan dinner only; the small children still get their own meals for the whole day.
    for (const day of menus[1]!.days) expect(day.meals.map((m) => m.mealType)).toEqual(["breakfast", "lunch", "snack", "dinner"]);
    for (const day of menus[0]!.days) expect(day.meals).toHaveLength(3);
  });

  it("never repeats a dish within a day and varies the week", () => {
    const p = prefs({ children: 1, childrenAges: [1], budgetEur: 200 });
    const [menu] = little(p).menus;
    for (const day of menu!.days) expect(new Set(day.meals.map((m) => m.recipeId)).size).toBe(day.meals.length);
    expect(menu!.recipes.length).toBeGreaterThanOrEqual(14);
  });

  it("keeps the household's allergens and diet out of the children's menu", () => {
    for (const allergies of [["milk"], ["eggs"], ["gluten"], ["fish"], ["milk", "eggs", "gluten"]]) {
      const p = prefs({ children: 2, childrenAges: [0, 1], childrenMonths: [10, 0], allergies, budgetEur: 200 });
      for (const menu of little(p).menus) {
        expect(menu.recipes.length, allergies.join()).toBeGreaterThan(0);
        for (const r of menu.recipes) for (const x of r.ingredients) {
          expect(CATALOG.get(x.ingredientId)!.allergens.filter((a) => allergies.includes(a)), `${r.id} ${x.ingredientId}`).toEqual([]);
        }
        expect(littleMenuProblems([menu], CATALOG, p)).toEqual([]);
      }
    }
    const vegan = prefs({ diet: "vegan", children: 1, childrenAges: [1], budgetEur: 200 });
    for (const r of little(vegan).menus[0]!.recipes) for (const x of r.ingredients) expect(CATALOG.get(x.ingredientId)!.isAnimal, r.id).toBe(false);
  });

  it("does not put a small child on the adults' keto or low-sugar regime", () => {
    const p = prefs({ diet: "keto", menuStyle: "low_sugar", children: 1, childrenAges: [1], budgetEur: 250 });
    const [menu] = little(p).menus;
    const ids = new Set(menu!.recipes.flatMap((r) => r.ingredients.map((x) => x.ingredientId)));
    expect(ids.has("rice") || ids.has("oats") || ids.has("potatoes")).toBe(true);
  });

  it("only schedules fresh meat and fish on the days they keep for", () => {
    const p = prefs({ children: 1, childrenAges: [1], budgetEur: 200 });
    const [menu] = little(p).menus;
    const byId = new Map(menu!.recipes.map((r) => [r.id, r]));
    for (const day of menu!.days) for (const meal of day.meals) for (const x of byId.get(meal.recipeId)!.ingredients) {
      const ing = CATALOG.get(x.ingredientId)!;
      if (ing.perishability !== "stable" && ing.shelfLifeDays < 9) expect(day.day % 7, `${meal.recipeId} ${ing.id}`).toBeLessThan(ing.shelfLifeDays);
    }
  });

  it("is the same for the same inputs and differs between generations", () => {
    const p = prefs({ children: 1, childrenAges: [2], budgetEur: 200 });
    expect(little(p, "a")).toEqual(little(p, "a"));
    expect(JSON.stringify(little(p, "a").menus[0]!.days)).not.toBe(JSON.stringify(little(p, "b").menus[0]!.days));
  });

  it("rejects a menu that does not match the household", () => {
    const p = prefs({ children: 1, childrenAges: [0], childrenMonths: [7], budgetEur: 150 });
    const [menu] = little(p).menus;
    expect(littleMenuProblems([{ ...menu!, children: 3 }], CATALOG, p).join(" ")).toContain("sized for 3");
    const older = little(prefs({ children: 1, childrenAges: [0], childrenMonths: [11], budgetEur: 150 }), "x").menus[0]!;
    const tooOld = older.recipes.find((r) => LITTLE_RECIPES.find((l) => l.id === r.id)!.fromMonths > 7);
    expect(tooOld).toBeDefined();
    expect(littleMenuProblems([{ ...menu!, recipes: [...menu!.recipes, tooOld!] }], CATALOG, p).join(" ")).toContain("months");
    const toddlerDish = little(prefs({ children: 1, childrenAges: [1], budgetEur: 150 })).menus[0]!.recipes[0]!;
    expect(littleMenuProblems([{ ...menu!, recipes: [toddlerDish] }], CATALOG, p).join(" ")).toContain("not a baby recipe");
    expect(littleMenuProblems([menu!], CATALOG, prefs({ budgetEur: 150 })).join(" ")).toContain("no child of that age");
  });
});

describe("a family menu with small children", () => {
  const family = prefs({ adults: 2, children: 3, childrenAges: [0, 2, 6], childrenMonths: [8, 0, 0], budgetEur: 260, days: 7 });

  it("puts the children's food on the same shopping list, inside the budget", () => {
    const inp = inputsFor(family);
    const result = planFromLibrary(inp, "family");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.little?.map((m) => m.stage)).toEqual(["baby", "toddler"]);
    expect(result.grocery.total).toBeLessThanOrEqual(family.budgetEur);
    const portions = householdPortions(family);
    expect(portions).toBe(2.6);
    expect(auditSavedGroceryCoverage(result.plan, CATALOG, portions, result.grocery)).toEqual([]);
    // The list covers more than the family dishes alone: the children's ingredients are bought too.
    const withLittle = computeNeeds(result.plan, CATALOG, portions).reduce((s, n) => s + n.quantity, 0);
    const without = computeNeeds({ ...result.plan, little: undefined }, CATALOG, portions).reduce((s, n) => s + n.quantity, 0);
    expect(withLittle).toBeGreaterThan(without);
    expect(buildGroceryList({ ...result.plan, little: undefined }, CATALOG, inp.offersByIngredient, portions, START, true).total)
      .toBeLessThanOrEqual(result.grocery.total);
  });

  it("keeps the children's menu when the plan is stored and read back", () => {
    const inp = inputsFor(family);
    const result = planFromLibrary(inp, "family");
    if (!result.ok) throw new Error("no plan");
    const name = (id: string) => CATALOG.get(id)!.nameBg;
    const stored: StoredPlan = {
      recipes: result.plan.recipes.map((r) => storedRecipe(r, name, 2.6, CATALOG)) as StoredPlan["recipes"],
      days: result.plan.days.map((d) => ({ day: d.day, date: START, meals: d.meals.map((m) => ({ meal_type: m.mealType, recipe_id: m.recipeId })) })),
      little_ones: result.plan.little!.map((m) => ({ stage: m.stage, children: m.children, from_months: m.fromMonths, notes: m.notes,
        recipes: m.recipes.map((r) => storedRecipe(r, name, m.children, CATALOG)) as StoredPlan["recipes"],
        days: m.days.map((d) => ({ day: d.day, meals: d.meals.map((x) => ({ meal_type: x.mealType, recipe_id: x.recipeId })) })) })),
    };
    const restored = planFromStored(stored);
    const total = (plan: typeof restored) => computeNeeds(plan, CATALOG, 2.6).map((n) => `${n.ingredientId}:${n.trip}:${n.quantity.toFixed(4)}`).sort();
    expect(total(restored)).toEqual(total(result.plan));
    expect(littleMenuProblems(restored.little, CATALOG, family)).toEqual([]);
  });
});

describe("small children in a diet group", () => {
  const meatOrFish = (ids: string[]) => ids.filter((id) => CATALOG.get(id)!.isMeat || CATALOG.get(id)!.isFish);
  const littleIngredients = (p: Preferences, seed: string) =>
    little(p, seed).menus.flatMap((m) => m.recipes.flatMap((r) => r.ingredients.map((i) => i.ingredientId)));
  // An omnivore household whose vegetarian (or halal) member eats with a toddler: the toddler's menu keeps that diet.
  const withGroup = (diet: "vegetarian" | "halal"): Preferences => prefs({
    adults: 2, children: 1, childrenAges: [1], childrenMonths: [4], diet: "omnivore", budgetEur: 250, days: 7,
    dietGroups: [{ diet, adults: 1, children: 1, childrenAges: [1] }],
  });

  it("keeps a vegetarian group's toddler off meat and fish", () => {
    const p = withGroup("vegetarian");
    for (const seed of ["a", "b", "c"]) {
      const menus = little(p, seed).menus;
      expect(menus.map((m) => m.stage)).toEqual(["toddler"]);
      expect(meatOrFish(littleIngredients(p, seed)), seed).toEqual([]);
    }
  });

  it("keeps a halal group's toddler off pork", () => {
    const p = withGroup("halal");
    for (const seed of ["a", "b", "c"]) {
      expect(littleIngredients(p, seed).filter((id) => CATALOG.get(id)!.isPork), seed).toEqual([]);
    }
  });

  it("rejects a toddler menu with meat for a vegetarian group in the final check", () => {
    const omnivore = prefs({ adults: 2, children: 1, childrenAges: [1], childrenMonths: [4], diet: "omnivore", budgetEur: 250, days: 7 });
    const menus = little(omnivore, "meat").menus;
    const withMeat = menus.find((m) => m.recipes.some((r) => meatOrFish(r.ingredients.map((i) => i.ingredientId)).length));
    if (!withMeat) throw new Error("expected an omnivore toddler menu with meat or fish");
    expect(littleMenuProblems([withMeat], CATALOG, omnivore)).toEqual([]);
    expect(littleMenuProblems([withMeat], CATALOG, withGroup("vegetarian")).some((p) => p.includes("diet:vegetarian"))).toBe(true);
  });

  it("does not hold the toddler to an adult-only group's diet or an adult regime", () => {
    const p = prefs({ adults: 2, children: 1, childrenAges: [1], childrenMonths: [4], diet: "omnivore", budgetEur: 250, days: 7,
      dietGroups: [{ diet: "vegetarian", adults: 1, children: 0 }, { diet: "keto", adults: 1, children: 1, childrenAges: [1] }] });
    const ids = ["a", "b", "c"].flatMap((seed) => littleIngredients(p, seed));
    expect(meatOrFish(ids).length).toBeGreaterThan(0);
  });
});

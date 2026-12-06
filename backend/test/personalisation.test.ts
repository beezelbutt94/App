import { describe, expect, it } from "vitest";
import { GOAL_ADULT_KCAL, adultCalorieTarget, householdPortions } from "../src/domain/household.js";
import { planningAdvice } from "../src/domain/planningQuality.js";
import { exclusionReason, validatePlanSafety } from "../src/domain/safety.js";
import type { Offer, PlanDraft, Preferences } from "../src/domain/types.js";
import { candidates, planFromLibrary, promoted, type LibraryInputs } from "../src/library/planner.js";
import { personalisation } from "../src/planner/data.js";
import { checkFeasibility, finalList, type PlanInputs } from "../src/planner/generate.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

const CATALOG = catalog();
const START = "2026-11-02";
const FRESH = new Set(["carrots", "cabbage", "tomatoes", "canned_tomatoes", "tomato_passata", "peppers", "spinach", "frozen_spinach",
  "frozen_peas", "frozen_mixed_veg", "zucchini", "pumpkin", "cucumbers", "lettuce", "mushrooms", "leeks", "apples", "bananas", "oranges"]);

function planInputs(p: Preferences, offers = catalogOffers()): PlanInputs {
  return { prefs: p, startDate: START, stores: [{ id: "store-1", chain: "lidl", name: "Store", city: null }],
    ingredients: CATALOG, offers: { byIngredient: offers, staleChains: [] } } as unknown as PlanInputs;
}
function inputsFor(p: Preferences, offers = catalogOffers()): LibraryInputs {
  const { prices, allowed } = checkFeasibility(planInputs(p, offers));
  return { prefs: p, startDate: START, ingredients: CATALOG, offersByIngredient: offers, prices, allowedIds: new Set(allowed.map((i) => i.id)) };
}
function week(p: Preferences, seed = "a", offers = catalogOffers()) {
  const result = planFromLibrary(inputsFor(p, offers), seed);
  if (!result.ok) throw new Error(`no plan: ${result.reason} ${result.problems.join("; ")}`);
  return result;
}
const dailyKcal = (plan: PlanDraft) => {
  const byId = new Map(plan.recipes.map((r) => [r.id, r]));
  return plan.days.reduce((s, d) => s + d.meals.reduce((n, m) => n + byId.get(m.recipeId)!.kcalPerPortion, 0), 0) / plan.days.length;
};
const dailyFresh = (plan: PlanDraft) => {
  const byId = new Map(plan.recipes.map((r) => [r.id, r]));
  return plan.days.map((d) => d.meals.reduce((n, m) => n + byId.get(m.recipeId)!.ingredients
    .filter((x) => FRESH.has(x.ingredientId)).reduce((q, x) => q + x.quantityPerPortion, 0), 0));
};
const uses = (plan: PlanDraft, ...ids: string[]) => plan.recipes.some((r) => r.ingredients.some((x) => ids.includes(x.ingredientId)));

// These tests plan whole weeks (up to 17 per test); a busy CI machine needs more than the 5 s default.
const WEEK_TIMEOUT = 30_000;

describe("saved favorite ingredients", { timeout: WEEK_TIMEOUT }, () => {
  const countMeals = (plan: PlanDraft, ingredientId: string) => {
    const recipes = new Map(plan.recipes.map((recipe) => [recipe.id, recipe]));
    return plan.days.flatMap((day) => day.meals).filter((meal) =>
      recipes.get(meal.recipeId)?.ingredients.some((item) => item.ingredientId === ingredientId)).length;
  };

  it("serves a favorite more often while keeping the same weekly euro budget", () => {
    const base = prefs({ budgetEur: 160 });
    const plain = week(base).plan;
    const favorite = week({ ...base, preferredIngredients: ["mushrooms"] });
    expect(countMeals(favorite.plan, "mushrooms")).toBeGreaterThan(countMeals(plain, "mushrooms"));
    expect(favorite.grocery.total).toBeLessThanOrEqual(base.budgetEur);
  });

  it("keeps excluded, allergenic, unavailable and unknown favorites out of the eligible dishes", () => {
    const p = prefs({ preferredIngredients: ["mushrooms", "eggs", "salmon", "missing_food"], excludedIngredients: ["mushrooms"], allergies: ["eggs"] });
    const pool = candidates(inputsFor(p, catalogOffers((id) => id !== "salmon")), "lunch");
    expect(pool.length).toBeGreaterThan(0);
    expect(pool.some((candidate) => candidate.hasFavorite)).toBe(false);
  });

  it("preserves the previous menu for a profile without favorites or with retired catalog IDs", () => {
    const base = prefs({ days: 3, budgetEur: 80 });
    expect(week({ ...base, preferredIngredients: ["retired_id"] }).plan).toEqual(week(base).plan);
  });
});

describe("menu goals", { timeout: WEEK_TIMEOUT }, () => {
  it("sizes adult portions by the goal unless the household set its own number", () => {
    expect(adultCalorieTarget({ calorieTargetPerAdult: null })).toBe(2200);
    expect(adultCalorieTarget({ calorieTargetPerAdult: null, menuGoal: "lose_weight" })).toBe(GOAL_ADULT_KCAL.lose_weight);
    expect(adultCalorieTarget({ calorieTargetPerAdult: null, menuGoal: "gain_weight" })).toBe(GOAL_ADULT_KCAL.gain_weight);
    expect(adultCalorieTarget({ calorieTargetPerAdult: null, menuGoal: "save_money" })).toBe(2200);
    expect(adultCalorieTarget({ calorieTargetPerAdult: 2000, menuGoal: "lose_weight" })).toBe(2000);
    expect(GOAL_ADULT_KCAL.lose_weight).toBeGreaterThanOrEqual(1500);
  });

  it("keeps children on their own reference when the adults eat less or more", () => {
    const child = (goal: Preferences["menuGoal"]) =>
      (householdPortions({ adults: 2, children: 1, childrenAges: [6], calorieTargetPerAdult: null, menuGoal: goal }) - 2) *
        adultCalorieTarget({ calorieTargetPerAdult: null, menuGoal: goal });
    expect(child("lose_weight")).toBeCloseTo(0.6 * 2200, 0);
    expect(child("gain_weight")).toBeCloseTo(0.6 * 2200, 0);
    expect(child("balanced")).toBeCloseTo(0.6 * 2200, 0);
  });

  it("plans a lighter week for weight loss and a fuller one for weight gain", () => {
    const base = dailyKcal(week(prefs({ budgetEur: 160 })).plan);
    const lose = dailyKcal(week(prefs({ budgetEur: 160, menuGoal: "lose_weight" })).plan);
    const gain = dailyKcal(week(prefs({ budgetEur: 160, menuGoal: "gain_weight" })).plan);
    expect(lose).toBeLessThan(base - 200);
    expect(lose).toBeGreaterThan(GOAL_ADULT_KCAL.lose_weight * 0.9);
    expect(lose).toBeLessThan(GOAL_ADULT_KCAL.lose_weight * 1.1);
    expect(gain).toBeGreaterThan(base + 200);
    expect(gain).toBeGreaterThan(GOAL_ADULT_KCAL.gain_weight * 0.9);
  });

  it("spends clearly less when the goal is a lower grocery bill, and does not buy upgrades", () => {
    for (const seed of ["a", "b"]) {
      const normal = week(prefs({ budgetEur: 160 }), seed);
      const saving = week(prefs({ budgetEur: 160, menuGoal: "save_money" }), seed);
      expect(saving.grocery.total).toBeLessThan(normal.grocery.total * 0.95);
      const p = prefs({ budgetEur: 160, menuGoal: "save_money" });
      expect(finalList(saving.plan, planInputs(p)).total).toBeLessThanOrEqual(saving.grocery.total + 0.01);
    }
  });

  it("tells the household what the goal changed, without medical claims", () => {
    const text = (p: Partial<Preferences>) => planningAdvice(prefs(p)).join(" ");
    expect(text({ menuGoal: "lose_weight" })).toContain("1800 kcal");
    expect(text({ menuGoal: "lose_weight" })).toContain("не медицинска препоръка");
    expect(text({ menuGoal: "gain_weight" })).toContain("2600 kcal");
    expect(text({ menuGoal: "save_money" })).toContain("по-ниска сметка");
    expect(text({ menuStyle: "low_sugar" })).toContain("без добавена захар");
    expect(text({ menuStyle: "high_vitamin" })).toContain("зеленчуци и плодове");
    expect(text({})).not.toContain("отслабване");
  });
});

describe("menu styles", { timeout: WEEK_TIMEOUT }, () => {
  it("leaves added sugar and honey out of a low-sugar week", () => {
    const p = prefs({ budgetEur: 160, menuStyle: "low_sugar" });
    expect(exclusionReason(CATALOG.get("sugar")!, p)).toBe("style:low_sugar");
    expect(exclusionReason(CATALOG.get("honey")!, p)).toBe("style:low_sugar");
    expect(exclusionReason(CATALOG.get("apples")!, p)).toBeNull();
    for (const seed of ["a", "b", "c"]) expect(uses(week(p, seed).plan, "sugar", "honey"), seed).toBe(false);
    const sweet: PlanDraft = { notes: [], days: [{ day: 0, meals: [{ mealType: "breakfast", recipeId: "r" }] }], recipes: [{ id: "r", name: "x",
      mealType: "breakfast", steps: ["x"], prepMinutes: 5, kcalPerPortion: 300, difficulty: "novice", cuisine: "bulgarian",
      ingredients: [{ ingredientId: "oats", quantityPerPortion: 60, unit: "g" }, { ingredientId: "honey", quantityPerPortion: 10, unit: "g" }] }] };
    expect(validatePlanSafety(sweet, CATALOG, new Set(CATALOG.keys()), p).map((v) => v.detail)).toEqual(["honey (style:low_sugar)"]);
  });

  it("puts more vegetables and fruit on every day of a high-vitamin week", () => {
    const lowest = (style: Preferences["menuStyle"]) => Math.min(...["a", "b", "c"].map((seed) =>
      dailyFresh(week(prefs({ budgetEur: 160, menuStyle: style }), seed).plan).reduce((s, x) => s + x, 0) / 7));
    expect(lowest("high_vitamin")).toBeGreaterThan(lowest("balanced"));
  });
});

describe("tofu", () => {
  it("stays out of every diet unless the household opts in", () => {
    const tofu = CATALOG.get("tofu")!;
    expect(exclusionReason(tofu, prefs())).toBe("excluded_by_default");
    expect(exclusionReason(tofu, prefs({ allowTofu: true }))).toBeNull();
    expect(exclusionReason(tofu, prefs({ diet: "vegan" }))).toBe("excluded_by_default");
    expect(exclusionReason(tofu, prefs({ diet: "vegan", allowTofu: true }))).toBeNull();
    expect(exclusionReason(tofu, prefs({ diet: "vegetarian" }))).toBe("excluded_by_default");
    expect(exclusionReason(tofu, prefs({ diet: "vegetarian", allowTofu: false }))).toBe("excluded_by_default");
    expect(exclusionReason(tofu, prefs({ diet: "vegetarian", allowTofu: true }))).toBeNull();
    // An opt-in never overrides an allergy or an explicit exclusion.
    expect(exclusionReason(tofu, prefs({ allowTofu: true, allergies: ["soy"] }))).toBe("allergen:soy");
    expect(exclusionReason(tofu, prefs({ allowTofu: true, excludedIngredients: ["тофу"] }))).toBe("excluded_by_user");
    const count = (p: Preferences) => candidates(inputsFor(p), "dinner").filter((c) => c.lib.protein === "tofu").length;
    expect(count(prefs({ budgetEur: 160 }))).toBe(0);
    expect(count(prefs({ budgetEur: 160, allowTofu: true }))).toBeGreaterThan(0);
  });
});

describe("what the children do not eat", { timeout: WEEK_TIMEOUT }, () => {
  it("stays out of every shared dish", () => {
    const p = prefs({ budgetEur: 200, children: 1, childrenAges: [5], childDislikes: ["mushrooms", "hake", "spinach", "frozen_spinach"] });
    expect(exclusionReason(CATALOG.get("mushrooms")!, p)).toBe("excluded_by_child");
    for (const seed of ["a", "b"]) expect(uses(week(p, seed).plan, "mushrooms", "hake", "spinach", "frozen_spinach"), seed).toBe(false);
  });
});

describe("discounts first", { timeout: WEEK_TIMEOUT }, () => {
  const withPromo = (id: string, factor: number) => {
    const offers = catalogOffers();
    offers.set(id, offers.get(id)!.map((o): Offer => ({ ...o, promoPrice: Math.round(o.price * factor * 100) / 100 })));
    return offers;
  };

  it("recognises a real store promotion, never an estimate or a pantry item", () => {
    const p = prefs({ budgetEur: 200 });
    expect(promoted(inputsFor(p), "mushrooms")).toBe(false);
    expect(promoted(inputsFor(p, withPromo("mushrooms", 0.8)), "mushrooms")).toBe(true);
    const estimate = catalogOffers();
    estimate.set("mushrooms", estimate.get("mushrooms")!.map((o): Offer => ({ ...o, promoPrice: o.price * 0.8, source: "baseline" })));
    expect(promoted(inputsFor(p, estimate), "mushrooms")).toBe(false);
    const expired = catalogOffers();
    expired.set("mushrooms", expired.get("mushrooms")!.map((o): Offer => ({ ...o, promoPrice: o.price * 0.8, validTo: "2026-10-30" })));
    expect(promoted(inputsFor(p, expired), "mushrooms")).toBe(false);
    const home = prefs({ budgetEur: 200, pantry: ["sunflower_oil"] });
    expect(promoted(inputsFor(home, withPromo("sunflower_oil", 0.8)), "sunflower_oil")).toBe(false);
  });

  it("builds more of the week on what is on promotion, even when the discount is tiny", () => {
    const p = prefs({ budgetEur: 200 });
    const mealsUsing = (id: string, offers: Map<string, Offer[]>) => ["s0", "s1", "s2", "s3"].reduce((sum, seed) => {
      const plan = week(p, seed, offers).plan;
      const byId = new Map(plan.recipes.map((r) => [r.id, r]));
      return sum + plan.days.reduce((n, d) => n + d.meals.filter((m) => byId.get(m.recipeId)!.ingredients.some((x) => x.ingredientId === id)).length, 0);
    }, 0);
    // A 1% discount barely changes the price: what moves the menu is the preference for promoted products.
    for (const id of ["mushrooms", "pumpkin"]) {
      expect(mealsUsing(id, withPromo(id, 0.99)), id).toBeGreaterThan(mealsUsing(id, catalogOffers()));
    }
    const note = week(p, "s0", withPromo("pumpkin", 0.8)).plan.notes.join(" ");
    expect(note).toContain("в промоция тази седмица");
    expect(note).toContain("тиква");
  });
});

describe("reading the newer preference columns", () => {
  it("falls back to safe defaults for a database without them or malformed values", () => {
    expect(personalisation({})).toEqual({ menuGoal: "balanced", menuStyle: "balanced", allowTofu: false, childrenMonths: [], childDislikes: [] });
    expect(personalisation({ menu_goal: "bulk", menu_style: 7, allow_tofu: "yes", children_months: [3, 12, "x", 11], child_dislikes: ["hake", "DROP TABLE", 4] }))
      .toEqual({ menuGoal: "balanced", menuStyle: "balanced", allowTofu: false, childrenMonths: [3, -1, -1, 11], childDislikes: ["hake"] });
    expect(personalisation({ menu_goal: "save_money", menu_style: "low_sugar", allow_tofu: true }))
      .toMatchObject({ menuGoal: "save_money", menuStyle: "low_sugar", allowTofu: true });
  });
});

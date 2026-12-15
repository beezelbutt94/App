import { describe, expect, it } from "vitest";
import {
  applySwap, freshRecipeId, leftovers, planFromStored, reasonProblems, reconcileGrocery, withoutSlot, type ExistingLine,
} from "../src/domain/swap.js";
import { buildGroceryList, freezeNotes, withFreezeNote } from "../src/domain/grocery.js";
import type { PlanDraft, Recipe } from "../src/domain/types.js";
import { ingredients, offer } from "./fixtures.js";

const recipe = (r: Partial<Recipe> & Pick<Recipe, "id" | "ingredients">): Recipe => ({
  name: r.id, mealType: "dinner", prepMinutes: 30, kcalPerPortion: 500, steps: [], difficulty: "moderate", cuisine: "bulgarian", ...r,
});

// 1 portion; rice twice (200 g needed of a 1 kg bag), cheese pie once (400 g of 0.4 kg cheese + flour).
const plan: PlanDraft = {
  recipes: [
    recipe({ id: "rice", ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }] }),
    recipe({ id: "pie", name: "Баница", difficulty: "master_chef", prepMinutes: 120,
      ingredients: [{ ingredientId: "white_cheese", quantityPerPortion: 400, unit: "g" }, { ingredientId: "flour", quantityPerPortion: 300, unit: "g" }] }),
  ],
  days: [
    { day: 0, meals: [{ mealType: "dinner", recipeId: "rice" }] },
    { day: 1, meals: [{ mealType: "dinner", recipeId: "pie" }] },
    { day: 2, meals: [{ mealType: "dinner", recipeId: "rice" }] },
  ],
  notes: [],
};
const existing: ExistingLine[] = [
  { id: "g-rice", ingredientId: "rice", trip: 0, packs: 1, packSize: 1, cost: 2.5, regularCost: 2.5, checked: false },
  { id: "g-cheese", ingredientId: "white_cheese", trip: 0, packs: 1, packSize: 0.4, cost: 4, regularCost: 4, checked: false },
  { id: "g-flour", ingredientId: "flour", trip: 0, packs: 1, packSize: 1, cost: 1.2, regularCost: 1.2, checked: true },
];
const offers = new Map([
  ["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2.5 })]],
  ["eggs", [offer({ ingredientId: "eggs", packSize: 10, price: 3 })]],
  ["white_cheese", [offer({ ingredientId: "white_cheese", packSize: 0.4, price: 4 })]],
  ["flour", [offer({ ingredientId: "flour", packSize: 1, price: 1.2 })]],
]);
const reconcile = (p: PlanDraft) => reconcileGrocery(p, existing, ingredients(), offers, 1, "2026-11-02", true);

describe("recipe swap", () => {
  it("round-trips the stored plan shape", () => {
    const stored = {
      recipes: [{ id: "r1", name: "Таратор", meal_type: "dinner" as const, prep_minutes: 10, kcal_per_portion: 150, steps: ["a"],
        difficulty: "novice" as const, cuisine: "bulgarian" as const,
        ingredients: [{ ingredient_id: "rice", quantity_per_portion: 50, unit: "g" as const }] }],
      days: [{ day: 0, date: "2026-11-02", meals: [{ meal_type: "dinner" as const, recipe_id: "r1" }] }],
    };
    const p = planFromStored(stored);
    expect(p.recipes[0]).toMatchObject({ id: "r1", difficulty: "novice", ingredients: [{ ingredientId: "rice", quantityPerPortion: 50 }] });
    expect(p.days[0]!.meals[0]!.recipeId).toBe("r1");
  });

  it("offers the rest of an already-bought pack as free leftovers", () => {
    const rest = withoutSlot(plan, 1, 0); // without the pie
    const free = leftovers(rest, existing, ingredients(), 1);
    expect(free.get("rice")).toBeCloseTo(0.8); // 1 kg bag, 200 g still used
    expect(free.get("white_cheese")).toBeCloseTo(0.4);
    expect(free.get("flour")).toBeCloseTo(1);
  });

  it("replaces only that slot and drops the old recipe when nothing else uses it", () => {
    const omelette = recipe({ id: freshRecipeId(plan, "pie"), ingredients: [{ ingredientId: "eggs", quantityPerPortion: 3, unit: "pc" }] });
    const next = applySwap(plan, 1, 0, omelette);
    expect(next.recipes.map((r) => r.id)).toEqual(["rice", "pie-s1"]);
    expect(next.days[1]!.meals[0]!.recipeId).toBe("pie-s1");
    expect(next.days[0]!.meals[0]!.recipeId).toBe("rice");
  });

  it("buys only the extra packs, drops unneeded unticked items and keeps ticked ones", () => {
    const omelette = recipe({ id: "pie-s1", ingredients: [{ ingredientId: "eggs", quantityPerPortion: 3, unit: "pc" }] });
    const r = reconcile(applySwap(plan, 1, 0, omelette));
    expect(r.add.map((l) => [l.ingredientId, l.packs])).toEqual([["eggs", 1]]);
    expect(r.extraCost).toBe(3);
    expect(r.drop.map((l) => l.id)).toEqual(["g-cheese"]); // not needed, not bought yet
    expect(r.keep.map((l) => l.id)).toEqual(["g-rice", "g-flour"]); // flour is ticked off: it stays
    expect(r.total).toBe(2.5 + 1.2 + 3);
  });

  it("a meal made from leftovers adds nothing to the list", () => {
    const riceAgain = recipe({ id: "pie-s1", name: "Ориз с масло", ingredients: [{ ingredientId: "rice", quantityPerPortion: 150, unit: "g" }] });
    const r = reconcile(applySwap(plan, 1, 0, riceAgain));
    expect(r.add).toEqual([]);
    expect(r.extraCost).toBe(0);
  });

  it("checks that the replacement answers the reason", () => {
    const old = plan.recipes[1]!;
    const hard = recipe({ id: "x", name: "Мусака", difficulty: "test_of_skill", ingredients: [] });
    const easy = recipe({ id: "x", name: "Омлет", difficulty: "novice", prepMinutes: 10, ingredients: [] });
    expect(reasonProblems("too_difficult", old, easy, 10, 10)).toEqual([]);
    expect(reasonProblems("too_difficult", hard, hard, 10, 10).length).toBe(2); // same dish, not easier
    expect(reasonProblems("too_expensive", old, easy, 10, 9.5)).toEqual([]);
    expect(reasonProblems("too_expensive", old, easy, 10, 12)[0]).toMatch(/more expensive/);
    expect(reasonProblems("dislike_taste", old, { ...old, id: "pie-s1" }, 10, 10)[0]).toMatch(/rejected/);
  });
});

describe("freshness after a swap", () => {
  // Chicken (fridge life 2 days) on day 3 of the trip: frozen on shopping day, as the original shopping list plans it.
  const chickenPlan: PlanDraft = {
    recipes: [
      recipe({ id: "rice", ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }] }),
      recipe({ id: "chicken", ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 200, unit: "g" }] }),
    ],
    days: [0, 1, 2, 3].map((day) => ({ day, meals: [{ mealType: "dinner" as const, recipeId: day === 3 ? "chicken" : "rice" }] })),
    notes: [],
  };
  const chickenOffers = new Map([...offers, ["chicken_breast", [offer({ ingredientId: "chicken_breast", packSize: 0.5, price: 5 })]]]);

  it("agrees with the shopping list on what is late and when to freeze", () => {
    const list = buildGroceryList(chickenPlan, ingredients(), chickenOffers, 1, "2026-11-02", true);
    expect(list.late).toEqual([]);
    const chicken = list.lines.find((l) => l.ingredientId === "chicken_breast")!;
    expect(chicken.freezeBy).toBe("2026-11-03");
    // The same plan, reconciled against a list without the chicken: nothing is late, and the added line says freeze it.
    const reconciled = reconcileGrocery(chickenPlan, [], ingredients(), chickenOffers, 1, "2026-11-02", true);
    expect(reconciled.late).toEqual(list.late);
    const added = reconciled.add.find((l) => l.ingredientId === "chicken_breast")!;
    expect(added.cookBy).toBe(chicken.cookBy);
    expect(added.freezeBy).toBe(chicken.freezeBy);
  });

  it("names every meat the swapped plan keeps past its fridge life, bought now or already on the list", () => {
    expect(reconcileGrocery(chickenPlan, [], ingredients(), chickenOffers, 1, "2026-11-02", true).freeze).toEqual(["chicken_breast"]);
    // The chicken is already on the list (nothing to add), and the swap moved its meal to day 3: it still must be frozen.
    const bought: ExistingLine[] = [
      { id: "g-rice", ingredientId: "rice", trip: 0, packs: 1, packSize: 1, cost: 2.5, regularCost: 2.5, checked: false },
      { id: "g-chicken", ingredientId: "chicken_breast", trip: 0, packs: 1, packSize: 0.5, cost: 5, regularCost: 5, checked: true },
    ];
    const kept = reconcileGrocery(chickenPlan, bought, ingredients(), chickenOffers, 1, "2026-11-02", true);
    expect(kept.add).toEqual([]);
    expect(kept.freeze).toEqual(["chicken_breast"]);
    // Cooked within its fridge life, or already at home: nothing to freeze.
    const early = { ...chickenPlan, days: chickenPlan.days.map((d) => ({ ...d, meals: [{ mealType: "dinner" as const, recipeId: d.day === 1 ? "chicken" : "rice" }] })) };
    expect(reconcileGrocery(early, [], ingredients(), chickenOffers, 1, "2026-11-02", true).freeze).toEqual([]);
    expect(reconcileGrocery(chickenPlan, [], ingredients(), chickenOffers, 1, "2026-11-02", true, new Set(["chicken_breast"])).freeze).toEqual([]);
  });
});

describe("the freezer note of a swapped plan", () => {
  const name = (id: string) => ({ chicken_breast: "пилешко филе", trout: "пъстърва" })[id] ?? id;
  const budget = "Бюджетът е спазен.";
  const prices = "Цените са от тази седмица.";

  it("is the note a new plan would get for the same shopping list", () => {
    const fromList = freezeNotes({ lines: [{ ingredientId: "chicken_breast", freezeBy: "2026-11-03" }] } as never, name, "bg");
    expect(withFreezeNote([], ["chicken_breast"], name, "bg")).toEqual(fromList);
    expect(fromList[0]).toBe("Замрази в деня на пазаруване: пилешко филе. Размрази в хладилника вечерта преди ястието.");
  });

  it("appears when the swap brings in meat that waits past its fridge life", () => {
    expect(withFreezeNote([budget], ["chicken_breast"], name, "bg")).toEqual([
      budget, "Замрази в деня на пазаруване: пилешко филе. Размрази в хладилника вечерта преди ястието.",
    ]);
  });

  it("is rewritten in place when what must be frozen changes, in either language", () => {
    const before = [budget, "Замрази в деня на пазаруване: пъстърва. Размрази в хладилника вечерта преди ястието.", prices];
    expect(withFreezeNote(before, ["chicken_breast", "trout", "chicken_breast"], name, "bg")).toEqual([
      budget, "Замрази в деня на пазаруване: пилешко филе, пъстърва. Размрази в хладилника вечерта преди ястието.", prices,
    ]);
    const english = ["Freeze on shopping day: trout. Thaw it in the fridge the evening before the meal."];
    expect(withFreezeNote(english, ["chicken_breast"], (id) => id, "en")).toEqual([
      "Freeze on shopping day: chicken_breast. Thaw it in the fridge the evening before the meal.",
    ]);
  });

  it("goes away when the swap removes the last thing to freeze, and leaves the other notes alone", () => {
    const before = [budget, "Замрази в деня на пазаруване: пъстърва. Размрази в хладилника вечерта преди ястието.", prices];
    expect(withFreezeNote(before, [], name, "bg")).toEqual([budget, prices]);
    expect(withFreezeNote([budget, prices], [], name, "bg")).toEqual([budget, prices]);
  });
});

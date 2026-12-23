import { describe, expect, it } from "vitest";
import { applySwap, freshRecipeId, planFromStored, reasonProblems, reconcileList, type ExistingLine } from "../src/domain/swap.js";
import { buildIngredientList, coverTolerance, freezeNotes, withFreezeNote } from "../src/domain/grocery.js";
import { auditListCoverage } from "../src/domain/groceryCoverageAudit.js";
import type { PlanDraft, Recipe } from "../src/domain/types.js";
import { ingredients } from "./fixtures.js";

const recipe = (r: Partial<Recipe> & Pick<Recipe, "id" | "ingredients">): Recipe => ({
  name: r.id, mealType: "dinner", prepMinutes: 30, kcalPerPortion: 500, steps: [], difficulty: "moderate", cuisine: "bulgarian", ...r,
});

// 1 portion; rice twice (200 g in all), cheese pie once (400 g of cheese and 300 g of flour).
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
  { id: "g-rice", ingredientId: "rice", trip: 0, quantity: 0.2, checked: false },
  { id: "g-cheese", ingredientId: "white_cheese", trip: 0, quantity: 0.4, checked: false },
  { id: "g-flour", ingredientId: "flour", trip: 0, quantity: 0.3, checked: true },
];
// The week after a swap, against the week before it (`plan`) and the lines the list holds.
const reconcile = (p: PlanDraft, lines: ExistingLine[] = existing) => reconcileList(plan, p, lines, ingredients(), 1, "2026-11-02");
/** A week with no dishes yet: against it, every line of a plan is new. */
const nothing: PlanDraft = { recipes: [], days: [], notes: [] };
const omelette = recipe({ id: "pie-s1", ingredients: [{ ingredientId: "eggs", quantityPerPortion: 3, unit: "pc" }] });
const riceAgain = recipe({ id: "pie-s1", name: "Ориз с масло", ingredients: [{ ingredientId: "rice", quantityPerPortion: 150, unit: "g" }] });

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

  it("replaces only that slot and drops the old recipe when nothing else uses it", () => {
    const next = applySwap(plan, 1, 0, { ...omelette, id: freshRecipeId(plan, "pie") });
    expect(next.recipes.map((r) => r.id)).toEqual(["rice", "pie-s1"]);
    expect(next.days[1]!.meals[0]!.recipeId).toBe("pie-s1");
    expect(next.days[0]!.meals[0]!.recipeId).toBe("rice");
  });

  it("leaves the whole list alone when nothing about the week changed", () => {
    const r = reconcile(plan);
    expect(r.add).toEqual([]);
    expect(r.change).toEqual([]);
    expect(r.drop).toEqual([]);
    expect(r.keep.map((l) => l.id)).toEqual(["g-rice", "g-cheese", "g-flour"]);
    expect([...r.touched]).toEqual([]);
  });

  it("adds what the new dish needs, drops unticked lines no dish needs and keeps ticked ones", () => {
    const r = reconcile(applySwap(plan, 1, 0, omelette));
    expect(r.add.map((l) => [l.ingredientId, l.quantityNeeded, l.baseUnit])).toEqual([["eggs", 3, "pc"]]);
    expect(r.drop.map((l) => l.id)).toEqual(["g-cheese"]); // no dish needs it and it is not ticked off
    expect(r.keep.map((l) => l.id)).toEqual(["g-rice", "g-flour"]); // rice is unchanged; flour is ticked off, so it stays
  });

  it("rewrites an unticked line in place when the swapped week needs a different amount", () => {
    const r = reconcile(applySwap(plan, 1, 0, riceAgain));
    // The line keeps its id. The published Android app never forgets a line of the menu it shows, so a line that was
    // deleted and written again under a new id would stay on the phone next to its replacement.
    expect(r.change.map((c) => [c.id, c.line.ingredientId, c.line.quantityNeeded])).toEqual([["g-rice", "rice", 0.35]]);
    expect(r.add).toEqual([]);
    expect(r.drop.map((l) => l.id)).toEqual(["g-cheese"]);
    expect(r.keep.map((l) => l.id)).toEqual(["g-flour"]);
    expect([...r.touched].sort()).toEqual(["flour:0", "rice:0", "white_cheese:0"]);
  });

  it("leaves alone every line of an ingredient the swap does not change, whatever is written on it", () => {
    // An older list: the rice was written with a finer portion factor and is ticked off, and the flour was at home,
    // so it was never on the list. Neither is the swap's business when the pie stays.
    const older: ExistingLine[] = [
      { id: "g-rice", ingredientId: "rice", trip: 0, quantity: 0.19, checked: true },
      { id: "g-cheese", ingredientId: "white_cheese", trip: 0, quantity: 0.4, checked: false },
      { id: "g-honey", ingredientId: "honey", trip: 0, quantity: 0.05, checked: false },
    ];
    const withEggs = recipe({ id: "rice-s1", ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }, { ingredientId: "eggs", quantityPerPortion: 2, unit: "pc" }] });
    const r = reconcile(applySwap(plan, 0, 0, withEggs), older);
    expect(r.add.map((l) => [l.ingredientId, l.quantityNeeded])).toEqual([["eggs", 2]]); // no "rice 10 g", no flour
    expect(r.change).toEqual([]);
    expect(r.drop).toEqual([]); // the honey belongs to no dish of either week: not this swap's to remove
    expect(r.keep.map((l) => l.id)).toEqual(["g-rice", "g-cheese", "g-honey"]);
    expect([...r.touched]).toEqual(["eggs:0"]);
  });

  it("keeps a one-gram line and adds one for a new dish", () => {
    const pinch = recipe({ id: "pinch", ingredients: [{ ingredientId: "honey", quantityPerPortion: 1, unit: "g" }] });
    const seasoned: PlanDraft = { ...plan, recipes: [...plan.recipes, pinch],
      days: [...plan.days, { day: 3, meals: [{ mealType: "dinner", recipeId: "pinch" }] }] };
    const lines: ExistingLine[] = [...existing, { id: "g-honey", ingredientId: "honey", trip: 0, quantity: 0.001, checked: false }];
    // An unrelated swap leaves the gram of honey where it is.
    const unrelated = reconcileList(seasoned, applySwap(seasoned, 1, 0, omelette), lines, ingredients(), 1, "2026-11-02");
    expect(unrelated.keep.map((l) => l.id)).toContain("g-honey");
    expect(unrelated.drop.map((l) => l.id)).toEqual(["g-cheese"]);
    // A dish that brings a gram of honey to a week without any puts it on the list.
    const sweet = recipe({ id: "pie-s1", ingredients: [{ ingredientId: "honey", quantityPerPortion: 1, unit: "g" }] });
    const r = reconcile(applySwap(plan, 1, 0, sweet));
    expect(r.add.map((l) => [l.ingredientId, l.quantityNeeded])).toEqual([["honey", 0.001]]);
    // And the check before saving notices a missing gram.
    const next = applySwap(plan, 1, 0, sweet);
    expect(auditListCoverage(next, ingredients(), 1, { lines: [{ ingredientId: "rice", trip: 0, quantityNeeded: 0.2 }], late: [] }))
      .toEqual(["The ingredient list does not cover 0.001 kg of honey on trip 0."]);
  });

  it("moves two unticked lines of one ingredient into the first", () => {
    const twice: ExistingLine[] = [
      { id: "g-rice", ingredientId: "rice", trip: 0, quantity: 0.12, checked: false },
      { id: "g-rice-2", ingredientId: "rice", trip: 0, quantity: 0.08, checked: false },
    ];
    const r = reconcile(applySwap(plan, 1, 0, riceAgain), twice);
    expect(r.change.map((c) => [c.id, c.line.quantityNeeded])).toEqual([["g-rice", 0.35]]);
    expect(r.drop.map((l) => l.id)).toEqual(["g-rice-2"]);
    expect(r.add).toEqual([]);
  });

  it("counts ticked eggs as whole eggs", () => {
    const eggs = (n: number, id: string) => recipe({ id, ingredients: [{ ingredientId: "eggs", quantityPerPortion: n, unit: "pc" }] });
    const week = (dinner: Recipe): PlanDraft => ({ recipes: [dinner], days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: dinner.id }] }], notes: [] });
    // An older menu wrote "9.1 eggs" and the household ticked the line: ten eggs are in the fridge.
    const ticked: ExistingLine[] = [{ id: "g-eggs", ingredientId: "eggs", trip: 0, quantity: 9.1, checked: true }];
    const same = reconcileList(week(eggs(8, "a")), week(eggs(10, "b")), ticked, ingredients(), 1, "2026-11-02");
    expect(same.add).toEqual([]);
    const more = reconcileList(week(eggs(8, "a")), week(eggs(12, "b")), ticked, ingredients(), 1, "2026-11-02");
    expect(more.add.map((l) => [l.ingredientId, l.quantityNeeded])).toEqual([["eggs", 2]]);
    // The check before saving counts them the same way.
    expect(auditListCoverage(week(eggs(10, "b")), ingredients(), 1, { lines: [{ ingredientId: "eggs", trip: 0, quantityNeeded: 9.1 }], late: [] })).toEqual([]);
  });

  it("allows for the two decimals of the portion factor a menu row keeps, and no more", () => {
    // 2.6769 portions are kept as 2.68: on 8 kg that is 9 g, which is rounding and not food to buy.
    expect(coverTolerance(8, 2.68)).toBeCloseTo(0.0149, 4);
    expect(8 * (2.68 - 2.6769) / 2.68).toBeLessThan(coverTolerance(8, 2.68));
    // Never less than a gram and a half, never more than half of the amount itself.
    expect(coverTolerance(0.5, 2)).toBe(0.0015);
    expect(coverTolerance(0.001, 1)).toBe(0.0005);
  });

  it("asks only for what is still missing when part of an ingredient is already ticked off", () => {
    const ticked = existing.map((l) => (l.id === "g-rice" ? { ...l, checked: true } : l));
    const r = reconcile(applySwap(plan, 1, 0, riceAgain), ticked);
    expect(r.add.map((l) => [l.ingredientId, l.quantityNeeded])).toEqual([["rice", 0.15]]);
    expect(r.keep.map((l) => l.id)).toEqual(["g-rice", "g-flour"]);
  });

  it("adds nothing when what is ticked off already covers the swapped week", () => {
    const plenty: ExistingLine[] = [
      { id: "g-rice", ingredientId: "rice", trip: 0, quantity: 1, checked: true },
      { id: "g-rice-2", ingredientId: "rice", trip: 0, quantity: 0.1, checked: false },
    ];
    const r = reconcile(applySwap(plan, 1, 0, riceAgain), plenty);
    expect(r.add).toEqual([]);
    expect(r.drop.map((l) => l.id)).toEqual(["g-rice-2"]);
    expect(r.keep.map((l) => l.id)).toEqual(["g-rice"]);
  });

  it("checks that the replacement answers the reason", () => {
    const old = plan.recipes[1]!;
    const hard = recipe({ id: "x", name: "Мусака", difficulty: "test_of_skill", ingredients: [] });
    const easy = recipe({ id: "x", name: "Омлет", difficulty: "novice", prepMinutes: 10, ingredients: [] });
    expect(reasonProblems("too_difficult", old, easy)).toEqual([]);
    expect(reasonProblems("too_difficult", hard, hard).length).toBe(2); // same dish, not easier
    expect(reasonProblems("dislike_taste", old, { ...old, id: "pie-s1" })[0]).toMatch(/rejected/);
  });

  it("treats the published app's price reason as a plain request for another dish", () => {
    const old = plan.recipes[1]!;
    const harder = recipe({ id: "x", name: "Мусака", difficulty: "master_chef", prepMinutes: 180, ingredients: [] });
    expect(reasonProblems("too_expensive", old, harder)).toEqual([]);
    expect(reasonProblems("too_expensive", old, { ...old, id: "pie-s1" })[0]).toMatch(/rejected/);
  });
});

describe("freshness after a swap", () => {
  // Chicken (fridge life 2 days) on day 3 of the trip: frozen on shopping day, as the original list plans it.
  const chickenPlan: PlanDraft = {
    recipes: [
      recipe({ id: "rice", ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }] }),
      recipe({ id: "chicken", ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 200, unit: "g" }] }),
    ],
    days: [0, 1, 2, 3].map((day) => ({ day, meals: [{ mealType: "dinner" as const, recipeId: day === 3 ? "chicken" : "rice" }] })),
    notes: [],
  };

  it("agrees with the ingredient list on what is late and when to freeze", () => {
    const list = buildIngredientList(chickenPlan, ingredients(), 1, "2026-11-02");
    expect(list.late).toEqual([]);
    const chicken = list.lines.find((l) => l.ingredientId === "chicken_breast")!;
    expect(chicken.freezeBy).toBe("2026-11-03");
    // The same plan, reconciled against a list without the chicken: nothing is late, and the added line says freeze it.
    const reconciled = reconcileList(nothing, chickenPlan, [], ingredients(), 1, "2026-11-02");
    expect(reconciled.late).toEqual(list.late);
    const added = reconciled.add.find((l) => l.ingredientId === "chicken_breast")!;
    expect(added.cookBy).toBe(chicken.cookBy);
    expect(added.freezeBy).toBe(chicken.freezeBy);
  });

  it("names every meat the swapped plan keeps past its fridge life, new on the list or already on it", () => {
    expect(reconcileList(nothing, chickenPlan, [], ingredients(), 1, "2026-11-02").freeze).toEqual(["chicken_breast"]);
    // Cooked within its fridge life: nothing to freeze.
    const early = { ...chickenPlan, days: chickenPlan.days.map((d) => ({ ...d, meals: [{ mealType: "dinner" as const, recipeId: d.day === 1 ? "chicken" : "rice" }] })) };
    expect(reconcileList(nothing, early, [], ingredients(), 1, "2026-11-02").freeze).toEqual([]);
    // The chicken is already on the list (nothing to add), and the swap moved its meal to day 3: it still must be frozen.
    const onList: ExistingLine[] = [
      { id: "g-rice", ingredientId: "rice", trip: 0, quantity: 0.3, checked: false },
      { id: "g-chicken", ingredientId: "chicken_breast", trip: 0, quantity: 0.2, checked: true },
    ];
    const kept = reconcileList(early, chickenPlan, onList, ingredients(), 1, "2026-11-02");
    expect(kept.add).toEqual([]);
    expect(kept.change).toEqual([]);
    expect(kept.freeze).toEqual(["chicken_breast"]);
  });
});

describe("the freezer note of a swapped plan", () => {
  const name = (id: string) => ({ chicken_breast: "пилешко филе", trout: "пъстърва" })[id] ?? id;
  const first = "Хранителните стойности са приблизителни по съставките.";
  const last = "Детските порции са ориентировъчни.";

  it("is the note a new plan would get for the same ingredient list", () => {
    const fromList = freezeNotes({ lines: [{ ingredientId: "chicken_breast", freezeBy: "2026-11-03" }] } as never, name, "bg");
    expect(withFreezeNote([], ["chicken_breast"], name, "bg")).toEqual(fromList);
    expect(fromList[0]).toBe("Замрази в деня на пазаруване: пилешко филе. Размрази в хладилника вечерта преди ястието.");
  });

  it("appears when the swap brings in meat that waits past its fridge life", () => {
    expect(withFreezeNote([first], ["chicken_breast"], name, "bg")).toEqual([
      first, "Замрази в деня на пазаруване: пилешко филе. Размрази в хладилника вечерта преди ястието.",
    ]);
  });

  it("is rewritten in place when what must be frozen changes, in either language", () => {
    const before = [first, "Замрази в деня на пазаруване: пъстърва. Размрази в хладилника вечерта преди ястието.", last];
    expect(withFreezeNote(before, ["chicken_breast", "trout", "chicken_breast"], name, "bg")).toEqual([
      first, "Замрази в деня на пазаруване: пилешко филе, пъстърва. Размрази в хладилника вечерта преди ястието.", last,
    ]);
    const english = ["Freeze on shopping day: trout. Thaw it in the fridge the evening before the meal."];
    expect(withFreezeNote(english, ["chicken_breast"], (id) => id, "en")).toEqual([
      "Freeze on shopping day: chicken_breast. Thaw it in the fridge the evening before the meal.",
    ]);
  });

  it("goes away when the swap removes the last thing to freeze, and leaves the other notes alone", () => {
    const before = [first, "Замрази в деня на пазаруване: пъстърва. Размрази в хладилника вечерта преди ястието.", last];
    expect(withFreezeNote(before, [], name, "bg")).toEqual([first, last]);
    expect(withFreezeNote([first, last], [], name, "bg")).toEqual([first, last]);
  });
});

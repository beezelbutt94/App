import { describe, expect, it } from "vitest";
import { buildIngredientList, formatAmount, frontLoadPerishables, listLabel, tripFor } from "../src/domain/grocery.js";
import { householdPortions } from "../src/domain/household.js";
import type { PlanDraft } from "../src/domain/types.js";
import { ING, ingredients } from "./fixtures.js";

describe("household scaling", () => {
  it("scales children by age", () => {
    expect(householdPortions({ adults: 1, children: 0, childrenAges: [] })).toBe(1);
    expect(householdPortions({ adults: 2, children: 2, childrenAges: [3, 7] })).toBe(3);
    expect(householdPortions({ adults: 2, children: 1, childrenAges: [] })).toBe(2.6);
  });
});

describe("indivisible list amounts", () => {
  it("rounds eggs up to a whole count while preserving exact weighed vegetables", () => {
    const recipe: PlanDraft = {
      recipes: [{ id: "egg-potato", name: "Яйца с картофи", mealType: "dinner", prepMinutes: 20,
        kcalPerPortion: 400, difficulty: "novice", cuisine: "bulgarian", steps: ["Сготви"],
        ingredients: [
          { ingredientId: "eggs", quantityPerPortion: 1, unit: "pc" },
          { ingredientId: "potatoes", quantityPerPortion: 250, unit: "g" },
        ] }],
      days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "egg-potato" }] }],
      notes: [],
    };
    const result = buildIngredientList(recipe, ingredients(), 2.6, "2026-11-05");
    const eggs = result.lines.find(line => line.ingredientId === "eggs")!;
    const potatoes = result.lines.find(line => line.ingredientId === "potatoes")!;
    expect(eggs).toMatchObject({ quantityNeeded: 3, baseUnit: "pc", trip: 0, shopOn: "2026-11-05" }); // 1 egg × 2.6 portions
    expect(potatoes.quantityNeeded).toBeCloseTo(0.65); // 250 g × 2.6 portions
    expect(Number.isInteger(potatoes.quantityNeeded)).toBe(false);
  });
});

const twoDayPlan: PlanDraft = {
  recipes: [
    { id: "rice", name: "Ориз", mealType: "dinner", prepMinutes: 20, kcalPerPortion: 400, difficulty: "moderate" as const, cuisine: "bulgarian" as const, steps: [],
      ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }] },
    { id: "chicken", name: "Пиле", mealType: "dinner", prepMinutes: 30, kcalPerPortion: 500, difficulty: "moderate" as const, cuisine: "bulgarian" as const, steps: [],
      ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 200, unit: "g" },
        { ingredientId: "potatoes", quantityPerPortion: 250, unit: "g" }] },
  ],
  days: [
    { day: 0, meals: [{ mealType: "dinner", recipeId: "rice" }] },
    { day: 1, meals: [{ mealType: "dinner", recipeId: "rice" }] },
    { day: 2, meals: [{ mealType: "dinner", recipeId: "chicken" }] },
  ],
  notes: [],
};

describe("a recipe-only ingredient list", () => {
  it("names ingredients and amounts and nothing about products, prices, packs or shops", () => {
    const list = buildIngredientList(twoDayPlan, ingredients(), 2, "2026-11-02");
    expect(list.lines.map((l) => l.ingredientId).sort()).toEqual(["chicken_breast", "potatoes", "rice"]);
    const allowed = new Set(["ingredientId", "baseUnit", "trip", "shopOn", "quantityNeeded", "risk", "cookBy", "freezeBy"]);
    for (const line of list.lines) expect(Object.keys(line).filter((key) => !allowed.has(key))).toEqual([]);
    expect(Object.keys(list).sort()).toEqual(["late", "lines"]);
  });

  it("writes amounts the way a cook reads them, rounded up and never down", () => {
    expect(formatAmount(0.647, "kg", "bg")).toBe("650 г");
    expect(formatAmount(0.65, "kg", "bg")).toBe("650 г");
    expect(formatAmount(0.3, "kg", "en")).toBe("300 g");
    expect(formatAmount(0.996, "kg", "bg")).toBe("1 кг");
    expect(formatAmount(1.21, "kg", "bg")).toBe("1,25 кг");
    expect(formatAmount(1.2, "kg", "en")).toBe("1.2 kg");
    expect(formatAmount(0.2, "l", "bg")).toBe("200 мл");
    expect(formatAmount(1.5, "l", "en")).toBe("1.5 l");
    expect(formatAmount(2.2, "pc", "bg")).toBe("3 бр.");
    expect(formatAmount(4, "pc", "en")).toBe("4 pcs");
  });

  it("labels a line with the ingredient in the household's language and the amount", () => {
    expect(listLabel(ING.potatoes!, 0.65, "bg")).toBe("Картофи · 650 г");
    expect(listLabel(ING.potatoes!, 0.65, "en")).toBe("Potatoes · 650 g");
    expect(listLabel(ING.eggs!, 6, "bg")).toBe("Яйца · 6 бр.");
  });
});

describe("expiration routing", () => {
  it("moves days with highly perishable food to the start of the shopping trip", () => {
    const reordered = frontLoadPerishables(twoDayPlan, ingredients());
    expect(reordered.days[0]?.meals[0]?.recipeId).toBe("chicken");
    expect(reordered.days.map((d) => d.day)).toEqual([0, 1, 2]);
  });

  it("keeps a short-lived pastry ahead of meat that can be frozen and still reports impossible schedules", () => {
    const foods = ingredients();
    const pastry = { ...ING.flour!, id: "filo_pastry", perishability: "high" as const, shelfLifeDays: 2 };
    foods.set(pastry.id, pastry);
    const dish = (id: string) => ({ ...twoDayPlan.recipes[0]!, id,
      ingredients: [{ ingredientId: id, quantityPerPortion: 100, unit: "g" as const }] });
    const make = (slots: string[]): PlanDraft => ({ recipes: [dish("pork_mince"), dish(pastry.id)], notes: [],
      days: slots.map((recipeId, day) => ({ day, meals: [{ mealType: "dinner", recipeId }] })) });
    const feasible = make([pastry.id, "pork_mince", "pork_mince"]);
    const ordered = frontLoadPerishables(feasible, foods);
    expect(ordered.days[0]!.meals[0]!.recipeId).toBe(pastry.id);
    expect(frontLoadPerishables(ordered, foods)).toEqual(ordered);
    expect(buildIngredientList(ordered, foods, 1, "2026-12-03").late).toEqual([]);
    const impossible = make([pastry.id, pastry.id, pastry.id]);
    expect(buildIngredientList(frontLoadPerishables(impossible, foods), foods, 1, "2026-12-03").late)
      .toEqual([{ ingredientId: pastry.id, day: 2, cookBy: "2026-12-04" }]);
  });

  it("buys stable food once and perishables per weekly trip", () => {
    expect(tripFor(ING.rice!, 10, 14)).toBe(0);
    expect(tripFor(ING.chicken_breast!, 10, 14)).toBe(1);
  });

  it("computes cook-by and freeze-by dates", () => {
    // Chicken on day 3 outlives its 2-day fridge life: it is frozen on shopping day instead of being flagged late.
    const frozen = buildIngredientList(twoDayPlan, ingredients(), 2, "2026-11-02");
    expect(frozen.late).toEqual([]);
    expect(frozen.lines.find((l) => l.ingredientId === "chicken_breast")).toMatchObject({ freezeBy: "2026-11-03", cookBy: "2026-11-04" });
    // The same dish in the second week belongs to the second shopping trip, so it is fresh again.
    const secondWeek = { ...twoDayPlan, days: [...twoDayPlan.days, { day: 7, meals: twoDayPlan.days.find((d) => d.meals.some((m) => m.recipeId === "chicken"))!.meals }] };
    const twoTrips = buildIngredientList(secondWeek, ingredients(), 2, "2026-11-02");
    expect(twoTrips.late).toEqual([]);
    expect(twoTrips.lines.filter((l) => l.ingredientId === "chicken_breast").map((l) => [l.trip, l.shopOn]))
      .toEqual([[0, "2026-11-02"], [1, "2026-11-09"]]);

    const ok = buildIngredientList(frontLoadPerishables(twoDayPlan, ingredients()), ingredients(), 2, "2026-11-02");
    expect(ok.late).toEqual([]);
    expect(ok.lines.find((l) => l.ingredientId === "chicken_breast"))
      .toMatchObject({ quantityNeeded: 0.4, risk: "high", cookBy: "2026-11-02" });
    expect(ok.lines.find((l) => l.ingredientId === "chicken_breast")).not.toHaveProperty("freezeBy");
  });
});

describe("list quantity aggregation regressions", () => {
  it("aggregates repeated meals in grams into one line", () => {
    const plan: PlanDraft = {
      recipes: [{ id: "rice-meal", name: "Ориз", mealType: "dinner", prepMinutes: 15,
        kcalPerPortion: 300, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "rice", quantityPerPortion: 125, unit: "g" }] }],
      days: [0, 1, 2].map((day) => ({ day, meals: [{ mealType: "dinner" as const, recipeId: "rice-meal" }] })),
      notes: [],
    };
    const result = buildIngredientList(plan, ingredients(), 2, "2026-11-05");
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ ingredientId: "rice", quantityNeeded: 0.75 });
  });

  it("does not confuse egg pieces with grams when scaling the household", () => {
    const plan: PlanDraft = {
      recipes: [{ id: "eggs-meal", name: "Яйца", mealType: "breakfast", prepMinutes: 10,
        kcalPerPortion: 150, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "eggs", quantityPerPortion: 2, unit: "pc" }] }],
      days: [{ day: 0, meals: [{ mealType: "breakfast", recipeId: "eggs-meal" }] }], notes: [],
    };
    const result = buildIngredientList(plan, ingredients(), 2, "2026-11-05");
    expect(result.lines[0]).toMatchObject({ quantityNeeded: 4, baseUnit: "pc" });
  });
});


describe("mixed-diet list scaling", () => {
  it("counts a shared base for the household and a side only for its diet group", () => {
    const plan: PlanDraft = {
      recipes: [{ id: "shared", name: "Ориз с добавка", mealType: "dinner", prepMinutes: 20,
        kcalPerPortion: 350, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }],
        addOns: [{ diet: "omnivore", portions: 1, note: "Separate serving",
          ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 150, unit: "g" }] }] }],
      days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "shared" }] }], notes: [],
    };
    const list = buildIngredientList(plan, ingredients(), 3, "2026-11-05");
    expect(list.lines.find((line) => line.ingredientId === "rice")?.quantityNeeded).toBeCloseTo(0.3);
    expect(list.lines.find((line) => line.ingredientId === "chicken_breast")?.quantityNeeded).toBeCloseTo(0.15);
  });
});

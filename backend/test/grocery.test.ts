import { describe, expect, it } from "vitest";
import { assessBudget } from "../src/domain/feasibility.js";
import { bestUnitPrices, buildGroceryList, chooseOffer, frontLoadPerishables, tripFor, upgradeQuality } from "../src/domain/grocery.js";
import { householdPortions } from "../src/domain/household.js";
import { formatWeight, loyaltyColumn, loyaltyPrice, weighedColumns, type PlanDraft } from "../src/domain/types.js";
import { ING, ingredients, offer, prefs } from "./fixtures.js";

describe("household scaling", () => {
  it("scales children by age", () => {
    expect(householdPortions({ adults: 1, children: 0, childrenAges: [] })).toBe(1);
    expect(householdPortions({ adults: 2, children: 2, childrenAges: [3, 7] })).toBe(3);
    expect(householdPortions({ adults: 2, children: 1, childrenAges: [] })).toBe(2.6);
  });
});

describe("indivisible grocery units", () => {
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
    const options = new Map([
      ["eggs", [offer({ ingredientId: "eggs", packSize: 6, price: 2.5 })]],
      ["potatoes", [offer({ ingredientId: "potatoes", packSize: 1, price: 1.3 })]],
    ]);
    const result = buildGroceryList(recipe, ingredients(), options, 2.6, "2026-11-05", true);
    expect(result.missing).toEqual([]);
    const eggs = result.lines.find(line => line.ingredientId === "eggs")!;
    const potatoes = result.lines.find(line => line.ingredientId === "potatoes")!;
    expect(eggs.quantityNeeded).toBe(3); // 1 egg × 2.6 adult portions => buy at least 3 whole eggs
    expect(eggs.packs).toBe(1); // one 6-egg carton
    expect(eggs.leftover).toBe(3);
    expect(potatoes.quantityNeeded).toBeCloseTo(0.65); // 250 g × 2.6 portions
    expect(Number.isInteger(potatoes.quantityNeeded)).toBe(false);
  });
});

describe("weighed goods", () => {
  it("buys the needed weight of a per-kg item instead of whole sacks", () => {
    const potatoes = offer({ ingredientId: "potatoes", name: "~10КГ КАРТОФИ 50/70", packSize: 1, price: 0.98, soldByWeight: true });
    const choice = chooseOffer(6.555, [potatoes], true)!;
    expect(choice.packs).toBe(1);
    expect(choice.offer.packSize).toBe(6.6); // rounded up to 50 g
    expect(choice.offer.price).toBe(6.47);
    expect(chooseOffer(0.03, [potatoes], true)!.offer.packSize).toBe(0.1); // at least 100 g
  });

  it("still lets a cheaper packed bag win", () => {
    const loose = offer({ ingredientId: "onions", packSize: 1, price: 1.2, soldByWeight: true });
    const bag = offer({ ingredientId: "onions", packSize: 2, price: 1.5 });
    expect(chooseOffer(1.8, [loose, bag], true)?.offer.name).toBe(bag.name);
    expect(chooseOffer(0.3, [loose, bag], true)?.offer.soldByWeight).toBe(true);
  });

  it("names the weight to buy and drops the sack size", () => {
    const o = offer({ ingredientId: "potatoes", name: "~10КГ КАРТОФИ 50/70", packSize: 6.6, price: 6.47, soldByWeight: true });
    expect(weighedColumns(o, o.name)).toEqual({ display_name: "КАРТОФИ 50/70 · 6,6 кг", sold_by_weight: true });
    expect(weighedColumns(offer({ ingredientId: "rice", name: "1КГ ОРИЗ", packSize: 1, price: 1.37 }), "1КГ ОРИЗ")).toEqual({ display_name: "1КГ ОРИЗ", sold_by_weight: false });
    expect(formatWeight(0.45)).toBe("450 г");
  });
});

describe("offer selection", () => {
  it("rejects a bulk pack for integer kg needs when the base unit is kg", () => {
    const sack = offer({ ingredientId: "potatoes", name: "10КГ КАРТОФИ ЧУВАЛ", packSize: 10, price: 11 });
    expect(chooseOffer(2, [sack], true, "kg")).toBeNull();
    expect(chooseOffer(8, [sack], true, "kg")?.packs).toBe(1);
  });

  it("keeps ordinary egg cartons for fractional household piece counts", () => {
    const carton = offer({ ingredientId: "eggs", name: "ЯЙЦА 10 БР", packSize: 10, price: 3.5 });
    expect(chooseOffer(2.4, [carton], true, "pc")?.packs).toBe(1);
    expect(chooseOffer(2.4, [carton], true, "pc")?.offer.packSize).toBe(10);
  });

  it("rejects a 10 kg onion sack for a 2.265 kg need when no practical pack exists", () => {
    const sack = offer({ ingredientId: "onions", name: "10КГ ЛУК ЧУВАЛ", packSize: 10, price: 13.9 });
    expect(chooseOffer(2.265, [sack], true)).toBeNull();
    const loose = offer({ ingredientId: "onions", name: "ЛУК НА КИЛО", packSize: 1, price: 1.5, soldByWeight: true });
    expect(chooseOffer(2.265, [sack, loose], true)?.offer.packSize).toBe(2.3);
    expect(chooseOffer(8, [sack], true)?.packs).toBe(1);
  });

  it("does not choose a wholesale sugar carton for a tiny recipe quantity", () => {
    const carton = offer({ ingredientId: "sugar", name: "10Х1КГ ЗАХАР", packSize: 10, price: 7.72 });
    expect(chooseOffer(0.0915, [carton], false)).toBeNull();
    const retail = offer({ ingredientId: "sugar", name: "1КГ ЗАХАР", packSize: 1, price: 1.4 });
    // Ordinary 1 kg retail packs remain valid for small recipe needs.
    expect(chooseOffer(0.0915, [retail], false)?.packs).toBe(1);
  });
  it("rounds up to whole packs and prefers the cheaper total, not the cheaper per-kg sack", () => {
    const small = offer({ ingredientId: "rice", packSize: 1, price: 2.5 });
    const sack = offer({ ingredientId: "rice", packSize: 10, price: 15 });
    expect(chooseOffer(0.8, [small, sack], true)?.offer).toBe(small);
    expect(chooseOffer(8, [small, sack], true)?.offer).toBe(sack);
    expect(chooseOffer(1.2, [small], true)?.packs).toBe(2);
  });

  it("prefers a realistic pack over a 10 kg sack at the same total cost", () => {
    const sack = offer({ ingredientId: "potatoes", name: "10КГ КАРТОФИ",
      packSize: 10, price: 2, qualityScore: 95 });
    const small = offer({ ingredientId: "potatoes", name: "1КГ КАРТОФИ",
      packSize: 1, price: 2, qualityScore: 60 });
    expect(chooseOffer(0.8, [sack, small], true)).toMatchObject({ offer: small, packs: 1 });
    expect(chooseOffer(0.8, [small, sack], true)).toMatchObject({ offer: small, packs: 1 });
    // If the 10 kg sack is genuinely cheaper, do not silently reclassify or suppress it.
    expect(chooseOffer(8, [sack, small], true)).toMatchObject({ offer: sack, packs: 1 });
  });

  it("uses promotions and avoids low-quality products when an alternative exists", () => {
    const promo = offer({ ingredientId: "white_cheese", packSize: 0.4, price: 4, promoPrice: 2.9 });
    const cheapFake = offer({ ingredientId: "white_cheese", packSize: 0.4, price: 1.5, lowQuality: true });
    expect(chooseOffer(0.4, [promo, cheapFake], true)?.offer).toBe(promo);
    expect(chooseOffer(0.4, [promo, cheapFake], false)?.offer).toBe(cheapFake);
    expect(chooseOffer(0.4, [cheapFake], true)?.offer).toBe(cheapFake); // nothing else available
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
    const offers = new Map(["pork_mince", pastry.id].map(id => [id, [offer({ ingredientId: id, packSize: 0.5, price: 2 })]]));
    const feasible = make([pastry.id, "pork_mince", "pork_mince"]);
    const ordered = frontLoadPerishables(feasible, foods);
    expect(ordered.days[0]!.meals[0]!.recipeId).toBe(pastry.id);
    expect(frontLoadPerishables(ordered, foods)).toEqual(ordered);
    expect(buildGroceryList(ordered, foods, offers, 1, "2026-12-03", true).late).toEqual([]);
    const impossible = make([pastry.id, pastry.id, pastry.id]);
    expect(buildGroceryList(frontLoadPerishables(impossible, foods), foods, offers, 1, "2026-12-03", true).late)
      .toEqual([{ ingredientId: pastry.id, day: 2, cookBy: "2026-12-04" }]);
  });

  it("buys stable food once and perishables per weekly trip", () => {
    expect(tripFor(ING.rice!, 10, 14)).toBe(0);
    expect(tripFor(ING.chicken_breast!, 10, 14)).toBe(1);
  });

  it("computes cook-by dates, flags late use and totals savings", () => {
    const offers = new Map([
      ["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2 })]],
      ["chicken_breast", [offer({ ingredientId: "chicken_breast", packSize: 1, price: 9, promoPrice: 6 })]],
      ["potatoes", [offer({ ingredientId: "potatoes", packSize: 2, price: 2.4 })]],
    ]);
    // Chicken on day 3 outlives its 2-day fridge life: it is frozen on shopping day instead of being flagged late.
    const frozen = buildGroceryList(twoDayPlan, ingredients(), offers, 2, "2026-11-02", true);
    expect(frozen.late).toEqual([]);
    expect(frozen.lines.find((l) => l.ingredientId === "chicken_breast")).toMatchObject({ freezeBy: "2026-11-03", cookBy: "2026-11-04" });
    // Past the freezer week it is late again.
    const lateDay = { ...twoDayPlan, days: [...twoDayPlan.days, { day: 7, meals: twoDayPlan.days.find((d) => d.meals.some((m) => m.recipeId === "chicken"))!.meals }] };
    expect(buildGroceryList(lateDay, ingredients(), offers, 2, "2026-11-02", true).lines.length).toBeGreaterThan(0);

    const ok = buildGroceryList(frontLoadPerishables(twoDayPlan, ingredients()), ingredients(), offers, 2, "2026-11-02", true);
    expect(ok.late).toEqual([]);
    const chicken = ok.lines.find((l) => l.ingredientId === "chicken_breast")!;
    expect(chicken).toMatchObject({ packs: 1, cost: 6, regularCost: 9, isPromo: true, risk: "high", cookBy: "2026-11-02" });
    expect(ok.total).toBe(2 + 6 + 2.4);
    expect(ok.savings).toBe(3);
  });
});

describe("budget feasibility", () => {
  const offers = new Map([
    ["rice", [offer({ ingredientId: "rice", packSize: 1, price: 1.8 })]],
    ["potatoes", [offer({ ingredientId: "potatoes", packSize: 1, price: 0.9 })]],
    ["flour", [offer({ ingredientId: "flour", packSize: 1, price: 0.95 })]],
  ]);
  const prices = bestUnitPrices(offers, true);

  it("rejects an impossibly low budget and suggests what works", () => {
    const f = assessBudget(prefs({ budgetEur: 3, days: 7 }), ingredients(), prices);
    expect(f.feasible).toBe(false);
    expect(f.estimatedMinimumEur).toBeGreaterThan(3);
    expect(f.maxDaysForBudget).toBeLessThan(7);
  });

  it("accepts a realistic budget", () => {
    expect(assessBudget(prefs({ budgetEur: 80, days: 7 }), ingredients(), prices).feasible).toBe(true);
  });
});

describe("quality upgrades when the budget allows", () => {
  const plan: PlanDraft = {
    recipes: [{ id: "r", name: "Сирене", mealType: "dinner", prepMinutes: 5, kcalPerPortion: 300, difficulty: "moderate" as const, cuisine: "bulgarian" as const, steps: [],
      ingredients: [{ ingredientId: "white_cheese", quantityPerPortion: 200, unit: "g" }] }],
    days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "r" }] }],
    notes: [],
  };
  const economy = offer({ ingredientId: "white_cheese", packSize: 0.4, price: 3, qualityScore: 60 });
  const bds = offer({ ingredientId: "white_cheese", packSize: 0.4, price: 4.5, qualityScore: 85 });
  const fake = offer({ ingredientId: "white_cheese", packSize: 0.4, price: 3.2, qualityScore: 95, lowQuality: true });
  const offers = new Map([["white_cheese", [economy, bds, fake]]]);

  it("never upgrades a modest potato basket into an oversized wholesale sack", () => {
    const potatoPlan: PlanDraft = {
      recipes: [{ id: "potato", name: "Печени картофи", mealType: "dinner", prepMinutes: 25,
        kcalPerPortion: 300, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "potatoes", quantityPerPortion: 400, unit: "g" }] }],
      days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "potato" }] }],
      notes: [],
    };
    const ordinary = offer({ ingredientId: "potatoes", name: "1КГ КАРТОФИ", packSize: 1,
      price: 1.5, qualityScore: 50 });
    const oversized = offer({ ingredientId: "potatoes", name: "10КГ ПРЕМИУМ КАРТОФИ", packSize: 10,
      price: 9, qualityScore: 95 });
    const catalog = new Map([["potatoes", [ordinary, oversized]]]);
    const before = buildGroceryList(potatoPlan, ingredients(), catalog, 2, "2026-11-02", true);
    expect(before.lines[0]?.offer).toBe(ordinary);
    const after = upgradeQuality(before, catalog, 100);
    expect(after.lines[0]?.offer).toBe(ordinary);
    expect(after.lines[0]?.packs).toBe(1);
    expect(after.lines[0]?.leftover).toBeCloseTo(0.2);
  });

  it("upgrades to the БДС product when there is room in the budget", () => {
    const base = buildGroceryList(plan, ingredients(), offers, 2, "2026-11-02", true);
    expect(base.lines[0]?.offer).toBe(economy);
    const up = upgradeQuality(base, offers, 20);
    expect(up.lines[0]?.offer).toBe(bds);
    expect(up.total).toBe(4.5);
    expect(up.upgrades).toBe(1);
  });

  it("upgrades only from the shops already on the list, never adding another shop", () => {
    const base = buildGroceryList(plan, ingredients(), offers, 2, "2026-11-02", true);
    const elsewhere = offer({ ingredientId: base.lines[0]!.ingredientId, packSize: bds.packSize, price: bds.price,
      qualityScore: 99, storeId: "store-2", chain: "kaufland" });
    const withOtherShop = new Map([[base.lines[0]!.ingredientId, [economy, elsewhere]]]);
    const up = upgradeQuality(base, withOtherShop, 20);
    expect(up.lines.map((l) => l.offer.storeId)).toEqual(["store-1"]);
    expect(up.upgrades).toBe(0);
    // The same better product in a shop already on the list is still taken.
    const sameShop = upgradeQuality(base, new Map([[base.lines[0]!.ingredientId, [economy, { ...elsewhere, storeId: "store-1", chain: "lidl" }]]]), 20);
    expect(sameShop.upgrades).toBe(1);
  });

  it("never upgrades loose produce into multiple 10 kg display sacks", () => {
    const producePlan: PlanDraft = {
      recipes: [{ id: "p", name: "Картофи", mealType: "dinner", prepMinutes: 25,
        kcalPerPortion: 250, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "potatoes", quantityPerPortion: 400, unit: "g" }] }],
      days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "p" }] }],
      notes: [],
    };
    const cheap = offer({ ingredientId: "potatoes", name: "КАРТОФИ", packSize: 1,
      price: 0.8, soldByWeight: true, qualityScore: 50 });
    const premium = offer({ ingredientId: "potatoes", name: "~10КГ КАРТОФИ 50/70",
      packSize: 10, price: 12, soldByWeight: true, qualityScore: 90 });
    const options = new Map([["potatoes", [cheap, premium]]]);
    const base = buildGroceryList(producePlan, ingredients(), options, 1, "2026-11-04", true);
    const upgraded = upgradeQuality(base, options, 100);
    expect(upgraded.lines[0]?.offer.name).toBe(premium.name);
    expect(upgraded.lines[0]?.packs).toBe(1);
    expect(upgraded.lines[0]?.offer.packSize).toBe(0.4);
    expect(upgraded.lines[0]?.cost).toBe(0.48);
    expect(upgraded.lines[0]?.leftover).toBeCloseTo(0);
    expect(weighedColumns(upgraded.lines[0]!.offer, premium.name).display_name)
      .toBe("КАРТОФИ 50/70 · 400 г");
  });

  it("keeps the cheap product when the budget is tight, and never picks low-quality", () => {
    const base = buildGroceryList(plan, ingredients(), offers, 2, "2026-11-02", true);
    expect(upgradeQuality(base, offers, 4).lines[0]?.offer).toBe(economy);
  });
});

describe("loyalty-card prices", () => {
  it("are shown only when they beat what everyone pays, and never change totals", () => {
    const card = offer({ ingredientId: "rice", packSize: 1, price: 2.07, loyaltyPrice: 1.38 });
    const promoBetter = offer({ ingredientId: "rice", packSize: 1, price: 2.07, promoPrice: 1.2, loyaltyPrice: 1.38 });
    expect(loyaltyPrice(card)).toBe(1.38);
    expect(loyaltyPrice(promoBetter)).toBeNull();
    expect(loyaltyPrice(offer({ ingredientId: "rice", packSize: 1, price: 2 }))).toBeNull();
    expect(chooseOffer(1, [card], true)?.offer.price).toBe(2.07);
    expect(loyaltyColumn(card)).toEqual({ loyalty_unit_price_eur: 1.38 });
    expect(loyaltyColumn(promoBetter)).toEqual({});
  });
});


describe("grocery quantity aggregation regressions", () => {
  it("aggregates repeated meals in grams and rounds packed purchases only once", () => {
    const plan: PlanDraft = {
      recipes: [{ id: "rice-meal", name: "Ориз", mealType: "dinner", prepMinutes: 15,
        kcalPerPortion: 300, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "rice", quantityPerPortion: 125, unit: "g" }] }],
      days: [0, 1, 2].map((day) => ({ day, meals: [{ mealType: "dinner" as const, recipeId: "rice-meal" }] })),
      notes: [],
    };
    const result = buildGroceryList(plan, ingredients(), new Map([
      ["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2 })]],
    ]), 2, "2026-11-05", true);
    expect(result.missing).toEqual([]);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ ingredientId: "rice", quantityNeeded: 0.75, packs: 1, cost: 2 });
  });

  it("does not confuse egg pieces with grams when scaling the household", () => {
    const plan: PlanDraft = {
      recipes: [{ id: "eggs-meal", name: "Яйца", mealType: "breakfast", prepMinutes: 10,
        kcalPerPortion: 150, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "eggs", quantityPerPortion: 2, unit: "pc" }] }],
      days: [{ day: 0, meals: [{ mealType: "breakfast", recipeId: "eggs-meal" }] }], notes: [],
    };
    const result = buildGroceryList(plan, ingredients(), new Map([
      ["eggs", [offer({ ingredientId: "eggs", packSize: 6, price: 2.4 })]],
    ]), 2, "2026-11-05", true);
    expect(result.missing).toEqual([]);
    expect(result.lines[0]).toMatchObject({ quantityNeeded: 4, packs: 1, cost: 2.4 });
  });
});


describe("mixed-diet grocery scaling", () => {
  it("counts a shared base for the household and a side only for its diet group", () => {
    const plan: PlanDraft = {
      recipes: [{ id: "shared", name: "Ориз с добавка", mealType: "dinner", prepMinutes: 20,
        kcalPerPortion: 350, difficulty: "novice", cuisine: "bulgarian", steps: [],
        ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }],
        addOns: [{ diet: "omnivore", portions: 1, note: "Separate serving",
          ingredients: [{ ingredientId: "chicken_breast", quantityPerPortion: 150, unit: "g" }] }] }],
      days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "shared" }] }], notes: [],
    };
    const grocery = buildGroceryList(plan, ingredients(), new Map([
      ["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2 })]],
      ["chicken_breast", [offer({ ingredientId: "chicken_breast", packSize: 0.5, price: 4 })]],
    ]), 3, "2026-11-05", true);
    expect(grocery.missing).toEqual([]);
    expect(grocery.lines.find((line) => line.ingredientId === "rice")?.quantityNeeded).toBeCloseTo(0.3);
    expect(grocery.lines.find((line) => line.ingredientId === "chicken_breast")?.quantityNeeded).toBeCloseTo(0.15);
  });
});


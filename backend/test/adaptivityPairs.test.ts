import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { householdPortions } from "../src/domain/household.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import type { Offer, Preferences } from "../src/domain/types.js";
import { runBoardPlan } from "../src/board/controller.js";
import { savePlan } from "../src/planner/generate.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

const data = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), rpc: vi.fn() }));
vi.mock("../src/supabase.js", async (original) => ({
  ...(await original<typeof import("../src/supabase.js")>()),
  db: () => ({ from: () => ({ insert: data.insert, update: data.update }), rpc: data.rpc }),
}));

const ingredients = catalog();
const startDate = "2026-11-09";
const evidence: Record<string, unknown>[] = [];
beforeAll(() => {
  for (const [k, v] of Object.entries({
    PLANNER: "library",
    SUPABASE_URL: "https://qa.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
    PUBLIC_BASE_URL: "https://api.invalid",
    CRON_SECRET: "x".repeat(32),
  }))
    vi.stubEnv(k, v);
  data.insert.mockResolvedValue({ data: null, error: null });
  data.update.mockImplementation(() => ({ eq: async () => ({ data: null, error: null }) }));
  data.rpc.mockImplementation(async (_name, { p_lines, p_budget_eur }) => {
    const cents = p_lines.reduce(
      (n: number, l: { packs: number; price_eur: number }) => n + Math.round(l.packs * l.price_eur * 100),
      0,
    );
    return {
      data: { currency: "EUR", total_eur: cents / 100, within_budget: cents <= p_budget_eur * 100 },
      error: null,
    };
  });
});
afterAll(() => {
  vi.unstubAllEnvs();
  if (process.env.ADAPTIVITY_OUT) writeFileSync(process.env.ADAPTIVITY_OUT, JSON.stringify(evidence));
});

type Options = { baseline?: boolean };
async function menu(name: string, changes: Partial<Preferences>, options: Options = {}, seed = "paired") {
  const p = prefs({ days: 3, budgetEur: 90, storeIds: ["varna"], ...changes });
  const store = p.storeIds[0]!;
  // Same synthetic two-city catalogue each time. Only the selected branch contributes offers.
  const offers = new Map<string, Offer[]>();
  for (const [id, rows] of catalogOffers()) {
    const regional = ["varna", "sofia"].flatMap((city) =>
      rows.map((o) => ({
        ...o,
        storeId: city,
        productId: city + "-" + id,
        price: Math.round(o.price * (city === "varna" ? 100 : 120)) / 100,
      })),
    );
    offers.set(
      id,
      regional
        .filter((o) => o.storeId === store)
        .map((o) => (options.baseline ? { ...o, source: "baseline", productId: null } : o)),
    );
  }
  const inputs = {
    prefs: p,
    startDate,
    ingredients,
    stores: [{ id: store, name: store, city: store, chain: "lidl" }],
    offers: { byIngredient: offers, staleChains: [] },
  };
  const result = await runBoardPlan(inputs, new Map(), { menuId: seed });
  await savePlan(seed, "synthetic", inputs, result);
  const rows = data.insert.mock.lastCall![0] as Array<{
    cost_eur: number;
    unit: string;
    packs: number;
    quantity_needed: number;
    store_id: string;
    price_source: string;
    ingredient_id: string;
    display_name: string;
    unit_price_eur: number;
  }>;
  const saved = data.update.mock.lastCall![0];
  const total = rows.reduce((c, r) => c + Math.round(r.cost_eur * 100), 0) / 100;
  expect(total).toBe(saved.total_cost_eur);
  expect(total).toBeLessThanOrEqual(p.budgetEur);
  expect(result.plan.days).toHaveLength(p.days);
  const slots = result.plan.days.flatMap((d) => d.meals.map((m) => m.recipeId));
  expect(slots).toHaveLength(p.days * p.mealsPerDay);
  for (const d of result.plan.days) expect(new Set(d.meals.map((m) => m.recipeId)).size).toBe(d.meals.length);
  expect(validatePlanSafety(result.plan, ingredients, new Set(ingredients.keys()), p)).toEqual([]);
  for (const row of rows) {
    expect(row.store_id).toBe(store);
    expect(row.quantity_needed).toBeGreaterThan(0);
    expect(Number.isInteger(row.packs)).toBe(true);
    expect(row.unit).toBe(ingredients.get(row.ingredient_id)!.baseUnit);
    if (row.unit === "pc") expect(Number.isInteger(row.quantity_needed)).toBe(true);
    if (row.price_source === "baseline") expect(row.display_name).toContain("ориентировъчна");
  }
  expect(result.grocery.late).toEqual([]);
  expect(result.grocery.missing).toEqual([]);
  const portions = householdPortions(p);
  for (const recipe of saved.plan.recipes)
    for (const item of recipe.ingredients) {
      expect(item.quantity_household).toBe(Math.round(item.quantity_per_portion * portions * 10) / 10);
    }
  const used = new Set(result.plan.recipes.flatMap((r) => r.ingredients.map((i) => i.ingredientId)));
  evidence.push({
    name,
    seed,
    budget: p.budgetEur,
    portions,
    days: p.days,
    total,
    unique: new Set(slots).size,
    slots: slots.length,
    rows,
  });
  return { total, portions, used, rows, slots };
}
const variants: Array<[string, Partial<Preferences>]> = [
  ["single", { adults: 1 }],
  ["three adults", { adults: 3 }],
  ["family 2+2", { children: 2, childrenAges: [5, 9] }],
  ["family 2+3", { children: 3, childrenAges: [5, 9, 13] }],
  ["seven days", { days: 7 }],
  ["low budget", { budgetEur: 40 }],
  ["high budget", { budgetEur: 300 }],
  ["vegetarian", { diet: "vegetarian" }],
  ["vegan", { diet: "vegan" }],
  ["low carb", { diet: "low_carb" }],
  ["Sofia", { storeIds: ["sofia"] }],
  ["two meals", { mealsPerDay: 2 }],
];
it.each(variants)(
  "MENU-01–05 matched control vs %s",
  async (name, change) => {
    const a = await menu("control", {}),
      b = await menu(name, change);
    if (change.adults || change.children) {
      expect(b.portions).toBe(householdPortions(prefs(change)));
      expect(b.portions).not.toBe(a.portions);
      expect(b.rows).not.toEqual(a.rows);
    }
    if (change.days || change.mealsPerDay) expect(a.slots.length).not.toBe(b.slots.length);
    if (change.budgetEur || change.storeIds) expect(b.total).not.toBe(a.total);
    if (change.diet) expect(a.slots).not.toEqual(b.slots);
  },
  30000,
);
it("MENU-02–05 pantry, exclusion and child dislike act on food the control actually uses", async () => {
  const base = { children: 1, childrenAges: [6] };
  const a = await menu("child reference", base);
  const id = a.rows.find((r) => ingredients.get(r.ingredient_id)!.perishability === "stable")!.ingredient_id;
  for (const field of ["pantry", "excludedIngredients", "childDislikes"] as const) {
    const b = await menu(field, { ...base, [field]: [id] });
    expect(b.rows.some((r) => r.ingredient_id === id)).toBe(false);
    if (field !== "pantry") expect(b.used.has(id)).toBe(false);
  }
});
it("MENU-05 rejects an infeasible budget before saving any rows", async () => {
  const before = data.insert.mock.calls.length;
  await expect(menu("infeasible", { budgetEur: 1 })).rejects.toMatchObject({ code: "budget_too_low" });
  expect(data.insert.mock.calls.length).toBe(before);
});
it("MENU-05 compares store quote and estimated list projections", async () => {
  await menu("store prices", {});
  const b = await menu("estimated prices", {}, { baseline: true });
  expect(b.rows.every((r) => r.price_source === "baseline")).toBe(true);
});
it.each([3, 7])(
  "MENU-01 ten fixed seeds at %i days, replay first cart and slots",
  async (days) => {
    const signatures = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const seed = "matrix-" + i;
      const a = await menu("seed run", { days }, {}, seed);
      signatures.add(JSON.stringify(a.slots));
      if (i === 0) expect(await menu("seed replay", { days }, {}, seed)).toEqual(a);
    }
    expect(signatures.size).toBeGreaterThan(1);
  },
  120000,
);

it("MENU-05 holds the 2+2 family, seven days and seed constant across budget tiers", async () => {
  const family = { children: 2, childrenAges: [5, 9], days: 7 };
  const totals = [];
  for (const budgetEur of [110, 180, 300]) {
    totals.push((await menu("family budget " + budgetEur, {...family, budgetEur})).total);
  }
  expect(new Set(totals).size).toBeGreaterThan(1);
  const before = data.insert.mock.calls.length;
  await expect(menu("family infeasible", {...family, budgetEur: 15})).rejects.toMatchObject({code:"budget_too_low"});
  expect(data.insert.mock.calls.length).toBe(before);
}, 30000);

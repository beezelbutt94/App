import { describe, expect, it } from "vitest";
import { COMPOSED_MEALS } from "../src/library/composedMeals.js";
import { candidates, isProperMeal, planFromLibrary, type LibraryInputs } from "../src/library/planner.js";
import { checkFeasibility, type PlanInputs } from "../src/planner/generate.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";
import type { Offer, Preferences } from "../src/domain/types.js";

const CATALOG = catalog();
const START = "2026-11-16";

/** Catalogue offers with the given ingredients on promotion (25% off). */
function offersWithPromo(promo: string[]): Map<string, Offer[]> {
  const offers = catalogOffers();
  for (const id of promo) {
    const [o] = offers.get(id)!;
    offers.set(id, [{ ...o!, promoPrice: Math.round(o!.price * 75) / 100 }]);
  }
  return offers;
}

function inputsFor(p: Preferences, offers: Map<string, Offer[]>): LibraryInputs {
  const planInputs: PlanInputs = { prefs: p, startDate: START, stores: [], ingredients: CATALOG, offers: { byIngredient: offers, staleChains: [] } };
  const { prices, allowed } = checkFeasibility(planInputs);
  return { prefs: p, startDate: START, ingredients: CATALOG, offersByIngredient: offers, prices, allowedIds: new Set(allowed.map((i) => i.id)) };
}

describe("composed meals (built from this week's promotions)", () => {
  it("are complete meals made only of catalogue ingredients, with steps in both languages", () => {
    for (const m of COMPOSED_MEALS) {
      for (const [id] of m.ingredients) expect(CATALOG.has(id), `${m.id}: ${id}`).toBe(true);
      for (const t of m.meals) expect(isProperMeal(m, t), `${m.id} as ${t}`).toBe(true);
      for (const id of m.promoKeys) expect(m.ingredients.some(([x]) => x === id), `${m.id} key ${id}`).toBe(true);
      expect(m.steps.bg.length).toBe(m.steps.en.length);
      const kcal = m.ingredients.reduce((s, [id, q, u]) => s + (u === "pc" ? q : q / 1000) * CATALOG.get(id)!.kcalPerUnit!, 0);
      const [min, max] = m.meals.includes("breakfast") ? [250, 900] : [450, 1100];
      expect(kcal, m.id).toBeGreaterThanOrEqual(min);
      expect(kcal, m.id).toBeLessThanOrEqual(max);
    }
  });

  it("join the pool only in a week when one of their key products is discounted", () => {
    const p = prefs({ adults: 2, budgetEur: 250 });
    const without = candidates(inputsFor(p, catalogOffers()), "dinner").map((c) => c.lib.id);
    expect(without.some((id) => id.startsWith("cmp-"))).toBe(false);
    const withSalami = candidates(inputsFor(p, offersWithPromo(["salami"])), "dinner").map((c) => c.lib.id);
    expect(withSalami).toContain("cmp-russian-salad-salami");
    expect(withSalami).not.toContain("cmp-cold-meze-lukanka");
  });

  it("are never offered to vegetarians, and pork plates never to halal households", () => {
    const promo = offersWithPromo(["salami", "frankfurters", "lukanka", "ham", "kebapcheta", "pork_neck"]);
    for (const diet of ["vegetarian", "vegan", "halal"] as const) {
      const ids = (["breakfast", "lunch", "dinner"] as const).flatMap((t) => candidates(inputsFor(prefs({ diet, budgetEur: 250 }), promo), t))
        .map((c) => c.lib.id);
      expect(ids.filter((id) => ["cmp-russian-salad-salami", "cmp-frankfurters-mash-pickles", "cmp-cold-meze-lukanka",
        "cmp-ham-cheese-toasts", "cmp-kebapcheta-potatoes-shopska", "cmp-pork-neck-potatoes-salad"].includes(id)), diet).toEqual([]);
    }
  });

  it("make it into a real menu when their products are on offer", () => {
    const p = prefs({ adults: 2, budgetEur: 300, days: 7 });
    const promo = offersWithPromo(["salami", "lutenitsa", "kebapcheta", "frankfurters", "pickles", "chicken_breast"]);
    const used = new Set<string>();
    for (const seed of ["a", "b", "c"]) {
      const result = planFromLibrary(inputsFor(p, promo), seed);
      if (!result.ok) throw new Error(result.problems.join("; "));
      for (const r of result.plan.recipes) used.add(r.id.replace(/-(breakfast|lunch|dinner|snack)$/, ""));
    }
    expect([...used].some((id) => id.startsWith("cmp-"))).toBe(true);
  });
});

it.each([false, true])("drops an expired trip promotion even when the household favors the ingredient: %s", (favorite) => {
  const offers = offersWithPromo(["salami"]);
  for (const offer of offers.get("salami")!) offer.validTo = START;
  const p = prefs({ adults: 2, days: 14, budgetEur: 300, preferredIngredients: favorite ? ["salami"] : [] });
  const c = candidates(inputsFor(p, offers), "dinner").find(x => x.lib.id === "cmp-russian-salad-salami")!;
  expect(c.hasFavorite).toBe(favorite);
  expect(c.promotedOnDay(0)).toContain("salami");
  expect(c.fitsDay(0)).toBe(true);
  expect(c.promotedOnDay(7)).not.toContain("salami");
  expect(c.fitsDay(7)).toBe(false);
});

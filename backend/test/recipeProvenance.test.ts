import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planFromStored } from "../src/domain/swap.js";
import { candidates } from "../src/library/planner.js";
import { LIBRARY } from "../src/library/recipes.js";
import { checkFeasibility, storedRecipe } from "../src/planner/generate.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

describe("authored culinary references", () => {
  it("keeps the web registry in sync with all independently deployed planner sources", () => {
    const file = new URL("../../web/content/culinaryReferences.json", import.meta.url);
    const approved = Object.fromEntries(LIBRARY.filter(r => r.culinaryReference).map(r => [r.id, r.culinaryReference]));
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(approved);
    for (const reference of Object.values(approved)) {
      const parsed = new URL(reference!);
      expect([parsed.protocol, parsed.username, parsed.password]).toEqual(["https:", "", ""]);
    }
  });

  it("retains the source identity when scaled dishes are saved and restored for a swap", () => {
    const ingredients = catalog();
    const startDate = "2026-12-02";
    const preferences = prefs({ adults: 1, budgetEur: 100, calorieTargetPerAdult: 1600 });
    const offers = { byIngredient: catalogOffers(), staleChains: [] };
    const { prices, allowed } = checkFeasibility({ prefs: preferences, ingredients, startDate, offers, stores: [] });
    const pool = candidates({ prefs: preferences, ingredients, prices, startDate, offersByIngredient: offers.byIngredient,
      allowedIds: new Set(allowed.map(i => i.id)) }, "lunch");
    const id = "lib-bg-main-patatnik";
    const candidate = pool.find(c => c.lib.id === id)!;
    expect(candidate.recipe.culinarySourceId).toBe(id);
    const stored = storedRecipe({ ...candidate.recipe, id: id + "-lunch" }, key => key, 1, ingredients);
    expect(stored.culinary_source_id).toBe(id);
    const restored = planFromStored({ recipes: [stored], days: [] }).recipes[0]!;
    expect(storedRecipe({ ...restored, id: id + "-s2" }, key => key, 1, ingredients).culinary_source_id).toBe(id);

    const legacy = pool.find(c => !c.lib.culinaryReference)!;
    expect(storedRecipe(legacy.recipe, key => key, 1, ingredients)).not.toHaveProperty("culinary_source_id");
  });
});

import { describe, expect, it } from "vitest";
import { COMPOSED_MEALS } from "../src/library/composedMeals.js";
import { candidates, isProperMeal, planFromLibrary } from "../src/library/planner.js";
import { catalog, libraryInputs } from "./catalog.js";
import { prefs } from "./fixtures.js";
import type { Preferences } from "../src/domain/types.js";

const CATALOG = catalog();
const START = "2026-11-16";
const UNIT = { kg: "g", l: "ml", pc: "pc" } as const;
const inputsFor = (p: Preferences) => libraryInputs(p, START, CATALOG);

describe("composed meals (quick plates put together from ready products)", () => {
  it("are complete meals made only of catalogue ingredients in their base units, with steps in both languages", () => {
    for (const m of COMPOSED_MEALS) {
      for (const [id, , unit] of m.ingredients) {
        expect(CATALOG.has(id), `${m.id}: ${id}`).toBe(true);
        // A plate that measures a food in the wrong unit would fail the safety check of every menu it is put in.
        expect(unit, `${m.id}: ${id}`).toBe(UNIT[CATALOG.get(id)!.baseUnit]);
      }
      for (const t of m.meals) expect(isProperMeal(m, t), `${m.id} as ${t}`).toBe(true);
      expect(m.steps.bg.length).toBe(m.steps.en.length);
      const kcal = m.ingredients.reduce((s, [id, q, u]) => s + (u === "pc" ? q : q / 1000) * CATALOG.get(id)!.kcalPerUnit!, 0);
      const [min, max] = m.meals.includes("breakfast") ? [250, 900] : [450, 1100];
      expect(kcal, m.id).toBeGreaterThanOrEqual(min);
      expect(kcal, m.id).toBeLessThanOrEqual(max);
    }
  });

  it("are in every week's pool, like any other library recipe", () => {
    const pool = candidates(inputsFor(prefs({ adults: 2 })), "dinner").map((c) => c.lib.id);
    for (const m of COMPOSED_MEALS.filter((x) => x.meals.includes("dinner"))) expect(pool, m.id).toContain(m.id);
  });

  it("are never offered to vegetarians, and pork plates never to halal households", () => {
    for (const diet of ["vegetarian", "vegan", "halal"] as const) {
      const ids = (["breakfast", "lunch", "dinner"] as const).flatMap((t) => candidates(inputsFor(prefs({ diet })), t))
        .map((c) => c.lib.id);
      expect(ids.filter((id) => ["cmp-russian-salad-salami", "cmp-frankfurters-mash-pickles", "cmp-cold-meze-lukanka",
        "cmp-ham-cheese-toasts", "cmp-kebapcheta-potatoes-shopska", "cmp-pork-neck-potatoes-salad"].includes(id)), diet).toEqual([]);
    }
  });

  it("make it into real menus, and every one of them can be planned", { timeout: 30_000 }, () => {
    const p = prefs({ adults: 2, days: 7 });
    const used = new Set<string>();
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const result = planFromLibrary(inputsFor(p), seed);
      if (!result.ok) throw new Error(result.problems.join("; "));
      for (const r of result.plan.recipes) used.add(r.id.replace(/-(breakfast|lunch|dinner|snack)$/, ""));
    }
    expect([...used].some((id) => id.startsWith("cmp-"))).toBe(true);
  });
});

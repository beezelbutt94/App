/** What a menu is made from: the household's settings, the ingredient catalogue and what its earlier swaps taught. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { catalog } from "./catalog.js";
import { ingredients, prefs } from "./fixtures.js";

const m = vi.hoisted(() => ({ ingredients: vi.fn(), lessons: vi.fn(), db: vi.fn() }));
vi.mock("../src/supabase.js", () => ({ db: m.db, must: <T>(r: { data: T }) => r.data }));
vi.mock("../src/planner/data.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/planner/data.js")>()), loadIngredients: m.ingredients, loadSwapLessons: m.lessons,
}));

import { MIN_USABLE_INGREDIENTS, PlanningError, allowedIngredients, loadInputs, usableIngredients } from "../src/planner/generate.js";

beforeEach(() => {
  vi.resetAllMocks();
  m.ingredients.mockResolvedValue(catalog());
  m.lessons.mockResolvedValue(["Домакинството намери мусаката за твърде трудна."]);
});

describe("loading what a menu is made from", () => {
  it("is the settings, the start date, the catalogue and the swap lessons — no shops, offers, pantry or budget", async () => {
    const household = prefs({ menuGoal: "gain_weight" });
    const inputs = await loadInputs(household, "2026-12-07", "user-1");
    expect(Object.keys(inputs).sort()).toEqual(["ingredients", "prefs", "startDate", "swapLessons"]);
    expect(inputs.prefs).toBe(household);
    expect(inputs.startDate).toBe("2026-12-07");
    expect(inputs.swapLessons).toEqual(["Домакинството намери мусаката за твърде трудна."]);
    expect(m.lessons).toHaveBeenCalledWith("user-1");
    expect(inputs.ingredients.size).toBe(catalog().size);
    // Nothing else is read: the catalogue and the lessons are the only two loads.
    expect(m.db).not.toHaveBeenCalled();
  });

  it("plans fresh food that does not keep for the first two days after shopping, and leaves the rest as the catalogue has it", async () => {
    const original = catalog();
    const inputs = await loadInputs(prefs(), "2026-12-07", "user-1");
    let shortened = 0;
    for (const [id, ingredient] of inputs.ingredients) {
      if (ingredient.perishability === "high") {
        expect(ingredient.shelfLifeDays, id).toBeLessThanOrEqual(2);
        if (original.get(id)!.shelfLifeDays > 2) shortened++;
      } else {
        expect(ingredient, id).toEqual(original.get(id));
      }
    }
    expect(shortened).toBeGreaterThan(0);
  });

  it("asks for no swap lessons when there is no user to ask about", async () => {
    const inputs = await loadInputs(prefs(), "2026-12-07");
    expect(inputs.swapLessons).toEqual([]);
    expect(m.lessons).not.toHaveBeenCalled();
  });
});

describe("enough to cook from", () => {
  it("needs at least eight ingredients the household may eat", () => {
    expect(MIN_USABLE_INGREDIENTS).toBe(8);
    const eight = ingredients();
    expect(eight.size).toBe(8);
    expect(usableIngredients({ prefs: prefs(), ingredients: eight }).map((i) => i.id).sort())
      .toEqual(["chicken_breast", "eggs", "flour", "honey", "pork_mince", "potatoes", "rice", "white_cheese"]);
    const seven = new Map([...eight].filter(([id]) => id !== "honey"));
    let thrown: unknown;
    try { usableIngredients({ prefs: prefs(), ingredients: seven }); } catch (err) { thrown = err; }
    expect(thrown).toBeInstanceOf(PlanningError);
    expect(thrown).toMatchObject({ code: "no_recipes", details: { allowed: 7 } });
  });

  it("counts only what the diet and the exclusions leave", () => {
    const vegan = { prefs: prefs({ diet: "vegan" }), ingredients: ingredients() };
    // Honey is an animal product for a vegan household, whatever its catalogue flags say.
    expect(allowedIngredients(vegan).map((i) => i.id).sort()).toEqual(["flour", "potatoes", "rice"]);
    expect(() => usableIngredients(vegan)).toThrow(PlanningError);
    const picky = { prefs: prefs({ excludedIngredients: ["Ориз"] }), ingredients: ingredients() };
    expect(allowedIngredients(picky).map((i) => i.id)).not.toContain("rice");
  });

  it("keeps an ingredient only one diet group may eat, for that group's add-ons", () => {
    const mixed = { prefs: prefs({ adults: 3, dietGroups: [{ diet: "vegan" as const, adults: 1, children: 0 }] }), ingredients: ingredients() };
    expect(allowedIngredients(mixed).map((i) => i.id)).toContain("chicken_breast");
    expect(usableIngredients(mixed)).toHaveLength(8);
  });
});

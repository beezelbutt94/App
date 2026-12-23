/**
 * Households with a declared allergy or a gluten-free diet are not given a menu (src/planner/allergyHold.ts).
 * The refusal has to come before any database call, AI call or background work, on every path that makes, saves or
 * changes a menu. Whether these households are served at all is the owner's decision: one switch in that file.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { catalog, libraryInputs } from "./catalog.js";
import { prefs } from "./fixtures.js";

const m = vi.hoisted(() => ({ db: vi.fn(), prefs: vi.fn(), ai: vi.fn() }));
vi.mock("../src/supabase.js", () => ({
  db: m.db,
  must: <T>(r: { data: T; error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; },
  requireUser: async () => ({ id: "owner" }),
}));
vi.mock("../src/planner/data.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/planner/data.js")>()), loadPreferences: m.prefs,
}));
vi.mock("../src/ai/client.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/ai/client.js")>()), structuredCall: m.ai,
}));

import { POST as swap } from "../api/menus/swap.js";
import { HttpError } from "../src/http.js";
import { planFromLibrary } from "../src/library/planner.js";
import {
  SERVES_ALLERGY_HOUSEHOLDS, allergyHold, allergyHoldCode, allergyHoldMessage, hasAllergies, requireAllergyService,
} from "../src/planner/allergyHold.js";
import { allergyNotes, generatePlan, savePlan } from "../src/planner/generate.js";
import { swapMeal } from "../src/planner/swap.js";

const HELD = [
  ["a declared milk allergy", prefs({ allergies: ["milk"] })],
  ["a gluten-free diet", prefs({ diet: "gluten_free" })],
  ["one gluten-free member in a mixed household", prefs({ adults: 3, dietGroups: [{ diet: "gluten_free", adults: 1, children: 0 }] })],
  // Children under three eat no portion of the family dishes; a gluten-free group of them still counts.
  ["a gluten-free group of children under three", prefs({ adults: 2, children: 1, childrenAges: [1],
    dietGroups: [{ diet: "gluten_free", adults: 0, children: 1, childrenAges: [1] }] })],
] as const;
const MENU = "88888888-5999-4333-8111-888888888888";
const START = "2026-12-07";
const post = (body: unknown) => new Request("https://api.example.test/api/menus/swap", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => vi.resetAllMocks());

describe("who is held back", () => {
  it("stays switched off until the owner decides to serve these households", () => {
    expect(SERVES_ALLERGY_HOUSEHOLDS).toBe(false);
  });

  it.each(HELD)("holds back %s", (_name, household) => {
    expect(hasAllergies(household)).toBe(true);
    expect(() => requireAllergyService(household)).toThrow(HttpError);
  });

  it("serves a household without an allergy, whatever its diet, exclusions or mix of diets", () => {
    for (const household of [prefs(), prefs({ diet: "vegan" }), prefs({ diet: "keto", excludedIngredients: ["rice"] }),
      prefs({ adults: 3, dietGroups: [{ diet: "vegetarian", adults: 1, children: 0 }] })]) {
      expect(hasAllergies(household)).toBe(false);
      expect(() => requireAllergyService(household)).not.toThrow();
    }
  });

  it("answers 409 with the code the website and the published app know, in the household's language", () => {
    const bg = allergyHold(prefs({ locale: "bg" }));
    expect(bg).toMatchObject({ status: 409, code: "unverified_product_labels" });
    expect(allergyHoldCode).toBe("unverified_product_labels");
    expect(bg.message).toContain("етикетите");
    expect(bg.message).toContain("не използва меню или смяна");
    const en = allergyHoldMessage({ locale: "en" });
    expect(en).toContain("product labels");
    expect(en).toContain("does not use a menu or swap");
  });
});

describe("the refusal comes before any work", () => {
  it.each(HELD)("plans no menu for %s: no database call and no AI call", async (_name, household) => {
    await expect(generatePlan({ prefs: household, startDate: START, ingredients: catalog() }, new Map(), { menuId: "m" }))
      .rejects.toMatchObject({ status: 409, code: "unverified_product_labels" });
    expect(m.db).not.toHaveBeenCalled();
    expect(m.ai).not.toHaveBeenCalled();
  });

  it("saves no menu for such a household, even a complete one planned before the allergy was declared", async () => {
    const made = planFromLibrary(libraryInputs(prefs(), START, catalog()), "allergy-hold");
    if (!made.ok) throw new Error(made.problems.join("; "));
    const inputs = { prefs: prefs({ allergies: ["milk"] }), startDate: START, ingredients: catalog() };
    await expect(savePlan("menu", "owner", inputs, { plan: made.plan, list: made.list, attempts: 1, guidance: [] }))
      .rejects.toMatchObject({ status: 409, code: "unverified_product_labels" });
    expect(m.db).not.toHaveBeenCalled();
  });

  it.each(HELD)("swaps no meal for %s, neither a generated dish nor one from the recipe book", async (_name, household) => {
    m.prefs.mockResolvedValue(household);
    for (const extra of [{}, { source: "book", draft_id: MENU }]) {
      const response = await swap(post({ menu_id: MENU, day: 0, meal_index: 0, reason: "dislike_taste", ...extra }));
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: { code: "unverified_product_labels", message: expect.stringContaining("етикетите") },
      });
    }
    // No lease, no count, no menu read: the refusal uses no swap.
    expect(m.db).not.toHaveBeenCalled();
    expect(m.ai).not.toHaveBeenCalled();
  });

  it("reads nothing but the menu itself when the swap engine is reached directly", async () => {
    m.prefs.mockResolvedValue(prefs({ allergies: ["eggs"], locale: "en" }));
    const read: Record<string, unknown> = {};
    read.select = () => read;
    read.eq = () => read;
    read.maybeSingle = async () => ({ data: { id: MENU, status: "ready", plan: { recipes: [], days: [] } }, error: null });
    const from = vi.fn(() => read);
    m.db.mockReturnValue({ from });
    await expect(swapMeal({ userId: "owner", menuId: MENU, day: 0, mealIndex: 0, reason: "dislike_taste" }))
      .rejects.toMatchObject({ status: 409, code: "unverified_product_labels", message: expect.stringContaining("product labels") });
    expect(from.mock.calls).toEqual([["menus"]]);
    expect(m.ai).not.toHaveBeenCalled();
  });
});

describe("the note about checking the pack", () => {
  it("is written for a household with an allergy, in its language, and for no one else", () => {
    expect(allergyNotes(prefs())).toEqual([]);
    expect(allergyNotes(prefs({ diet: "vegan" }))).toEqual([]);
    expect(allergyNotes(prefs({ allergies: ["milk"], locale: "bg" }))).toEqual([expect.stringContaining("може да съдържа следи")]);
    expect(allergyNotes(prefs({ diet: "gluten_free", locale: "en" }))).toEqual([expect.stringContaining("may contain traces")]);
  });
});

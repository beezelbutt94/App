import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanDraft } from "../src/domain/types.js";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";

const ai = vi.hoisted(() => ({ review: vi.fn(), draft: vi.fn() }));
vi.mock("../src/board/experts.js", () => ({expertAdvice: vi.fn(async () => [])}));
vi.mock("../src/ai/agents.js", async (original) => ({
  ...await original<typeof import("../src/ai/agents.js")>(), reviewNutrition: ai.review, draftMenu: ai.draft,
}));

beforeEach(() => {
  vi.resetModules(); ai.review.mockReset(); ai.draft.mockReset();
  for (const [key, value] of Object.entries({ SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40), PUBLIC_BASE_URL: "https://api.example.com",
    CRON_SECRET: "c".repeat(20), PLANNER: "ai" })) vi.stubEnv(key, value);
  ai.review.mockResolvedValue({ exclude: [], dailyKcalPerAdult: 1, guidance: [] });
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

const input = () => ({ prefs: prefs({ budgetEur: 300 }), startDate: "2026-11-02", stores: [],
  ingredients: catalog(), offers: { byIngredient: catalogOffers(), staleChains: [] } });

describe("AI drafts pass real nutrition, structural and basket checks", () => {
  it("recalculates invented calorie labels and keeps the configured adult target", async () => {
    const { checkFeasibility, generatePlan } = await import("../src/planner/generate.js");
    const { planFromLibrary } = await import("../src/library/planner.js");
    const inp = input(), f = checkFeasibility(inp);
    const lib = planFromLibrary({ ...inp, prices: f.prices, allowedIds: new Set(f.allowed.map((i) => i.id)),
      offersByIngredient: inp.offers.byIngredient }, "ai-validation");
    if (!lib.ok) throw new Error(lib.problems.join("; "));
    ai.draft.mockResolvedValue({ ...lib.plan, recipes: lib.plan.recipes.map((r) => ({ ...r, kcalPerPortion: 999999 })) });
    const result = await generatePlan(inp, new Map());
    expect(result.source).toBe("ai");
    expect(result.plan.recipes.every((r) => r.kcalPerPortion < 2000)).toBe(true);
    expect(ai.draft.mock.calls[0]![0].dailyKcalPerAdult).toBe(2200);
    expect(ai.draft.mock.calls[0]![0].offersByIngredient).toBe(inp.offers.byIngredient);
    expect(result.grocery.total).toBeLessThanOrEqual(300);
  });

  it("rejects calorie starvation even when an AI labels a rice-only week as adequate", async () => {
    const { generatePlan } = await import("../src/planner/generate.js");
    const plan: PlanDraft = { recipes: [{ id: "rice", name: "Rice", mealType: "dinner", steps: ["Boil rice."],
      difficulty: "novice", cuisine: "international", prepMinutes: 20, kcalPerPortion: 2200,
      ingredients: [{ ingredientId: "rice", quantityPerPortion: 10, unit: "g" }] }],
    days: Array.from({ length: 7 }, (_, day) => ({ day, meals: (["breakfast", "lunch", "dinner"] as const)
      .map((mealType) => ({ mealType, recipeId: "rice" })) })), notes: [] };
    ai.draft.mockResolvedValue(plan);
    await expect(generatePlan(input(), new Map())).rejects.toMatchObject({ code: "ai_failed",
      details: { problems: expect.arrayContaining([expect.stringContaining("ingredient-derived kcal")]) } });
    expect(ai.draft).toHaveBeenCalledTimes(3);
  });

  it("rejects three breakfasts disguised as the requested breakfast/lunch/dinner", async () => {
    const { generatePlan } = await import("../src/planner/generate.js");
    ai.draft.mockResolvedValue({ recipes: [{ id: "rice", name: "Rice", mealType: "breakfast",
      ingredients: [{ ingredientId: "rice", quantityPerPortion: 100, unit: "g" }],
      steps: ["Boil rice."], prepMinutes: 20, kcalPerPortion: 360, difficulty: "novice", cuisine: "international" }],
    days: Array.from({ length: 7 }, (_, day) => ({ day,
      meals: Array.from({ length: 3 }, () => ({ mealType: "breakfast", recipeId: "rice" })) })), notes: [] });
    await expect(generatePlan(input(), new Map())).rejects.toMatchObject({ details: {
      problems: expect.arrayContaining([expect.stringContaining("ordered meal types")]),
    } });
  });
});

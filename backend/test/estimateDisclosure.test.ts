import { beforeEach, describe, expect, it, vi } from "vitest";
import { ingredients, offer, prefs } from "./fixtures.js";
import { priceNotes, savePlan, type PlanInputs, type PlanResult } from "../src/planner/generate.js";
import type { GroceryLine } from "../src/domain/grocery.js";
import type { Offer } from "../src/domain/types.js";

const mocks = vi.hoisted(() => ({ update: vi.fn(), insert: vi.fn(), eq: vi.fn() }));
vi.mock("../src/supabase.js", () => ({
  db: () => ({ from: (table: string) => table === "menus"
    ? { update: mocks.update } : { insert: mocks.insert } }),
  must: (result: { data: unknown; error?: unknown }) => {
    if (result.error) throw result.error;
    return result.data;
  },
}));

const selected = (source: Offer["source"], ingredientId = "rice"): GroceryLine => ({
  ingredientId, trip: 1, shopOn: "2026-11-04", offer: offer({ ingredientId, packSize: 1,
    price: 2, source, productId: source === "baseline" ? null : "real-product" }),
  packs: 1, quantityNeeded: 1, unitPrice: 2, cost: 2, regularCost: 2,
  isPromo: false, risk: "stable", cookBy: null, leftover: 0, priceSource: source,
});
const inputs = (locale: "bg" | "en", estimatedIngredients: string[] = []): PlanInputs => ({
  prefs: prefs({ days: 1, locale }), startDate: "2026-11-04", stores: [], ingredients: ingredients(),
  offers: { byIngredient: new Map(), staleChains: [], estimatedIngredients },
});
const result = (lines: GroceryLine[]): PlanResult => ({
  plan: { recipes: [{ id: "rice-recipe", name: "Rice", mealType: "lunch", ingredients: [
    { ingredientId: "rice", quantityPerPortion: 100, unit: "g" },
  ], steps: ["Cook rice"], prepMinutes: 15, kcalPerPortion: 360, difficulty: "novice", cuisine: "international" }],
  days: [{ day: 0, meals: ["breakfast", "lunch", "dinner"].map((mealType) => ({
    mealType: mealType as "breakfast" | "lunch" | "dinner", recipeId: "rice-recipe",
  })) }], notes: ["Existing note"] },
  grocery: { lines, missing: [], late: [], total: lines.length * 2, regularTotal: lines.length * 2, savings: 0 },
  wasteAudit: { lines: [], sharedIngredientCount: 0, leftoverIngredientCount: 0,
    averageLeftoverShare: 0, missingIngredients: [] },
  guidance: [], attempts: 1, feasibility: { feasible: true, estimatedMinimumEur: 2, eurPerKcal: 0.002, maxDaysForBudget: 1 },
});

describe("persisted estimate disclosure uses actual selected prices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insert.mockResolvedValue({ data: null });
    mocks.eq.mockResolvedValue({ data: null });
    mocks.update.mockReturnValue({ eq: mocks.eq });
  });

  it("persists optional zero-waste insights alongside price disclosures", async () => {
    const generated = result([selected("scraper")]);
    generated.wasteAudit = {
      lines: [{ ingredientId: "rice", trip: 1, required: 0.5, purchased: 1,
        leftover: 0.5, leftoverShare: 0.5, recipeCount: 1 }],
      sharedIngredientCount: 0, leftoverIngredientCount: 1,
      averageLeftoverShare: 0.5, missingIngredients: [],
    };
    await savePlan("menu", "user", inputs("en"), generated);
    const saved = mocks.update.mock.calls[0]![0];
    expect(saved.cost_breakdown.waste_audit).toEqual(generated.wasteAudit);
    expect(saved.cost_breakdown.total_eur).toBe(2);
  });

  it.each([false, undefined])("persists a mixed packed/weighed basket without null weight flags (packed flag %s)", async (soldByWeight) => {
    const packed = selected("scraper");
    packed.offer.soldByWeight = soldByWeight;
    const weighed = selected("scraper", "potatoes");
    weighed.offer.soldByWeight = true;
    // PostgREST uses the union of a bulk insert's columns. A missing flag in any row becomes
    // NULL, rather than the column's DEFAULT false, when another row includes that flag.
    mocks.insert.mockImplementation(async (rows: Record<string, unknown>[]) => ({
      data: null,
      error: rows.some((row) => typeof row.sold_by_weight !== "boolean")
        ? new Error('null value in column "sold_by_weight" violates not-null constraint') : undefined,
    }));

    await expect(savePlan("menu", "user", inputs("en"), result([packed, weighed]))).resolves.toBeUndefined();
    expect(mocks.insert.mock.calls[0]![0]).toEqual([
      expect.objectContaining({ ingredient_id: "rice", sold_by_weight: false }),
      expect.objectContaining({ ingredient_id: "potatoes", sold_by_weight: true }),
    ]);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ status: "ready", total_cost_eur: 4 }));
  });

  it.each(["bg", "en"] as const)("discloses selected baseline prices even with fresh chains and no estimated ingredient hint (%s)", async (locale) => {
    await savePlan("menu", "user", inputs(locale), result([selected("baseline"), selected("baseline")]));
    const saved = mocks.update.mock.calls[0]![0];
    expect(saved.price_data_stale).toBe(false);
    expect(saved.cost_breakdown).toMatchObject({ has_estimated_prices: true, estimated_price_line_count: 2, estimated_price_chains: [],
      total_eur: 4, regular_total_eur: 4, estimate_reason: null });
    expect(saved.cost_breakdown.lines).toEqual(expect.arrayContaining([expect.objectContaining({
      price_source: "baseline", product_id: null, cost_eur: 2,
    })]));
    const name = locale === "bg" ? "Ориз" : "Rice";
    expect(saved.plan.notes).toEqual(["Existing note", ...priceNotes(inputs(locale), [name])]);
    const note = saved.plan.notes[1];
    expect(note).toContain(locale === "bg" ? "Продукти с ориентировъчни цени (1)" : "Items with estimated prices (1)");
    expect(note).toContain(locale === "bg" ? "референтни" : "reference");
    expect(note).toContain(locale === "bg" ? "не са потвърдени оферти" : "not confirmed store offers");
    expect(note.split(name)).toHaveLength(2);
  });

  it("does not label real selected offers estimated just because an unused estimate hint exists", async () => {
    await savePlan("menu", "user", inputs("en", ["rice"]), result([selected("kzp_open_data")]));
    const saved = mocks.update.mock.calls[0]![0];
    expect(saved.plan.notes).toEqual(["Existing note"]);
    expect(saved.cost_breakdown).toMatchObject({ has_estimated_prices: false, estimated_price_line_count: 0,
      estimated_price_chains: [], total_eur: 2 });
    expect(saved.cost_breakdown.lines[0]).toMatchObject({ price_source: "kzp_open_data", product_id: "real-product" });
  });

  it("preserves stale-chain metadata independently of whether selected prices are estimates", async () => {
    const input = inputs("en");
    input.offers.staleChains = ["lidl"];
    await savePlan("menu", "user", input, result([selected("scraper")]));
    const saved = mocks.update.mock.calls[0]![0];
    expect(saved.price_data_stale).toBe(true);
    expect(saved.cost_breakdown).toMatchObject({ has_estimated_prices: false,
      estimated_price_line_count: 0, estimated_price_chains: ["lidl"], estimate_reason: "stale_data" });
  });

  it("counts only selected baseline lines in mixed baskets, preserving actual offer provenance", async () => {
    const real = selected("scraper", "potatoes");
    real.priceSource = "baseline"; // disclosure must follow the actual selected offer, not an auxiliary hint.
    await savePlan("menu", "user", inputs("en"), result([selected("baseline"), real]));
    const saved = mocks.update.mock.calls[0]![0];
    expect(saved.cost_breakdown).toMatchObject({ has_estimated_prices: true, estimated_price_line_count: 1 });
    expect(saved.cost_breakdown.lines[1]).toMatchObject({ price_source: "scraper", product_id: "real-product" });
    expect(saved.plan.notes[1]).not.toContain("Potatoes");
  });
});

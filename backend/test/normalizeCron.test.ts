import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { structureProducts, reportError, rpc, updates, ingredients } = vi.hoisted(() => ({
  structureProducts: vi.fn(), reportError: vi.fn(), rpc: vi.fn(),
  updates: [] as { id: string; patch: Record<string, unknown> }[], ingredients: new Map<string, unknown>(),
}));
vi.mock("../src/env.js", () => ({ env: () => ({ CRON_SECRET: "x".repeat(32) }) }));
vi.mock("../src/ai/agents.js", () => ({ structureProducts }));
vi.mock("../src/observability.js", () => ({ reportError }));
vi.mock("../src/board/admin.js", () => ({ createMarketingDraft: vi.fn() }));
vi.mock("../src/planner/data.js", () => ({ loadIngredients: async () => ingredients }));
vi.mock("../src/supabase.js", () => ({
  db: () => ({
    rpc,
    from: () => ({ update: (patch: Record<string, unknown>) => ({
      eq: async (_column: string, id: string) => { updates.push({ id, patch }); return { error: null }; },
    }) }),
  }),
  must: (r: { data: unknown; error: unknown }) => { if (r.error) throw new Error("db"); return r.data; },
}));
import { AiError } from "../src/ai/client.js";
import { GET } from "../api/cron/normalize.js";

const call = () => GET(new Request("https://api.example.com/api/cron/normalize", { headers: { authorization: `Bearer ${"x".repeat(32)}` } }));

beforeEach(() => {
  vi.clearAllMocks();
  updates.length = 0;
  ingredients.clear();
  vi.stubEnv("AI_NORMALIZATION_ENABLED", "1");
  rpc.mockResolvedValue({ data: [{ id: "p1", chain_code: "lidl", raw_name: "Ориз 1 кг", price_eur: 2 }], error: null });
});

afterEach(() => vi.unstubAllEnvs());

describe("daily product normalisation", () => {
  it.each([undefined, "", "0"])("does not contact AI or the database when opt-in is %s", async (flag) => {
    vi.stubEnv("AI_NORMALIZATION_ENABLED", flag);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "disabled", reason: "ai_normalization_not_enabled" });
    expect(rpc).not.toHaveBeenCalled();
    expect(structureProducts).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("skips quietly with one warning when no AI provider is available", async () => {
    structureProducts.mockRejectedValue(new AiError("unavailable", "Free tier users do not have access to this model"));
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "skipped", reason: "ai_unavailable" });
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError.mock.calls[0]![1]).toMatchObject({ level: "warning" });
  });

  it("still reports a real failure as an error", async () => {
    structureProducts.mockRejectedValue(new Error("bad response shape"));
    const response = await call();
    expect(response.status).toBe(500);
    expect(reportError.mock.calls[0]![1]).toEqual({ route: "cron/normalize" });
  });

  it("refuses a caller without the cron secret", async () => {
    const response = await GET(new Request("https://api.example.com/api/cron/normalize"));
    expect(response.status).toBe(401);
    expect(structureProducts).not.toHaveBeenCalled();
  });

  it("stores a mapping only when the product's allergens and size agree with the ingredient", async () => {
    ingredients.set("bread_wholegrain", {
      id: "bread_wholegrain", nameBg: "Пълнозърнест хляб", nameEn: "Wholegrain bread", baseUnit: "kg", allergens: ["gluten"],
    });
    rpc.mockReset();
    rpc.mockResolvedValueOnce({ data: [
      { id: "nut-bread", chain_code: "lidl", raw_name: "Пълнозърнест хляб с орехи 500г", price_eur: 2 },
      { id: "wrong-size", chain_code: "lidl", raw_name: "Пълнозърнест хляб 500г", price_eur: 2 },
      { id: "good", chain_code: "lidl", raw_name: "Пълнозърнест хляб 500г", price_eur: 2 },
    ], error: null }).mockResolvedValue({ data: [], error: null });
    const result = { ingredientId: "bread_wholegrain", confidence: 0.9, lowQuality: false, qualityScore: 80, reason: "" };
    structureProducts.mockResolvedValue([
      { ...result, index: 0, packSize: 0.5 },
      { ...result, index: 1, packSize: 5 },
      { ...result, index: 2, packSize: 0.5 },
    ]);
    const response = await call();
    expect(await response.json()).toEqual({ processed: 3, mapped: 1, refused: 2 });
    const patch = (id: string) => updates.find((u) => u.id === id)!.patch;
    expect(patch("nut-bread")).not.toHaveProperty("ingredient_id");
    expect(patch("wrong-size")).not.toHaveProperty("ingredient_id");
    expect(patch("good")).toMatchObject({ ingredient_id: "bread_wholegrain", pack_size: 0.5, pack_unit: "kg", normalized_by: "ai" });
    expect(reportError).toHaveBeenCalledTimes(0);
  });
});

import { describe, expect, it, vi, beforeEach } from "vitest";
import { assembleOffers, loadOffers, nationalMedians, usableBaselines, type BaselineSample } from "../src/planner/data.js";

const { select, rpc } = vi.hoisted(() => ({ select: vi.fn(), rpc: vi.fn() }));
vi.mock("../src/supabase.js", () => ({
  db: () => ({ from: (table: string) => ({
    select: (columns: string) => {
      if (table === "regional_reference_prices") {
        const query = {
          eq: () => query, gte: () => query, lte: () => query,
          order: () => query, limit: async () => ({ data: [], error: null }),
        };
        return query;
      }
      if (table === "ingredients") return Promise.resolve({ data: [], error: null });
      return select(columns);
    },
  }), rpc }),
  must: (result: { data: unknown; error?: unknown }) => {
    if (result.error) throw result.error;
    return result.data;
  },
}));

const now = new Date("2026-11-04T03:34:00Z");
const day = 86_400_000;
const sample = (overrides: Partial<BaselineSample> = {}): BaselineSample => ({
  ingredient_id: "potatoes", chain_code: "lidl", avg_price_per_unit: 2,
  refreshed_at: now.toISOString(), sample_size: 5, ...overrides,
});
const store = { id: "l1", chain: "lidl", name: "Lidl", city: "Sofia" };

describe("baseline observation-age policy", () => {
  it("accepts 30 days inclusive, rejects older aggregates and excessive future skew", () => {
    const at = (delta: number) => sample({ refreshed_at: new Date(now.getTime() + delta).toISOString() });
    expect(usableBaselines([at(-30 * day), at(-30 * day - 1), at(300_000), at(300_001)], now))
      .toEqual([at(-30 * day), at(300_000)]);
    expect(usableBaselines([sample({ refreshed_at: "2026-11-04T05:34:00.000000+02:00" })], now)).toHaveLength(1);
  });

  it("rejects missing, malformed or impossible metadata and invalid sample counts", () => {
    for (const refreshed_at of [undefined, null, "", "bad", "2026-11-04", "2026-11-04T03:34:00", "2026-02-30T03:34:00Z", "2026-11-04T24:00:00Z"]) {
      expect(usableBaselines([sample({ refreshed_at })], now)).toEqual([]);
    }
    for (const sample_size of [undefined, null, "5", 0, -1, 1.2, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(usableBaselines([sample({ sample_size })], now)).toEqual([]);
    }
    for (const avg_price_per_unit of [0, -1, Infinity, NaN]) {
      expect(usableBaselines([sample({ avg_price_per_unit })], now)).toEqual([]);
    }
    expect(usableBaselines([sample()], new Date("bad"))).toEqual([]);
  });

  it("prevents expired rows contaminating either local fallback or national medians", () => {
    const retained = sample({ refreshed_at: "2026-09-01T00:00:00Z", avg_price_per_unit: 100 });
    const fresh = sample({ chain_code: "billa", avg_price_per_unit: 2 });
    const filtered = usableBaselines([retained, fresh], now);
    expect(nationalMedians(filtered).get("potatoes")).toBe(2);
    expect(assembleOffers([store], [], ["lidl"], filtered.filter((r) => r.chain_code === "lidl"))
      .byIngredient.size).toBe(0);
  });
});

describe("production baseline loader", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    rpc.mockImplementation((name: string) => Promise.resolve({ data: name === "current_offers_v2" ? [] : false }));
  });

  it("selects metadata and filters before both consumers, using observation date rather than menu date", async () => {
    const rows = [sample({ refreshed_at: "2026-09-01T00:00:00Z", avg_price_per_unit: 100 }),
      sample({ chain_code: "billa", avg_price_per_unit: 2 })];
    select.mockResolvedValue({ data: rows });
    try {
      const result = await loadOffers([store], "2026-09-02");
      expect(result.byIngredient.size).toBe(0);
      expect(result.nationalPrices?.get("potatoes")).toBe(2);
      expect(select).toHaveBeenCalledWith("ingredient_id, chain_code, avg_price_per_unit, refreshed_at, sample_size");
      expect(rows).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

import { describe, expect, it, vi, beforeEach } from "vitest";
import { assembleOffers, loadOffers, nationalMedians, usableBaselines, type BaselineSample } from "../src/planner/data.js";

const { select, rpc } = vi.hoisted(() => ({ select: vi.fn(), rpc: vi.fn() }));
vi.mock("../src/supabase.js", () => ({
  db: () => ({ from: () => ({ select }), rpc }),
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
    rpc.mockImplementation((name: string) => name === "current_offers_v2"
      ? { order: () => ({ limit: () => Promise.resolve({ data: [] }) }) }
      : Promise.resolve({ data: false }));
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

describe("multi-store price coverage", () => {
  it("retains every quote across stores, including after a page boundary", async () => {
    const requests: string[] = [];
    rpc.mockImplementation((name: string, params: { p_store_ids: string[] }) => {
      if (name !== "current_offers_v2") return Promise.resolve({ data: true });
      const [storeId] = params.p_store_ids;
      expect(params.p_store_ids).toHaveLength(1);
      let cursor = "";
      let limit = 0;
      const request = {
        order(field: string) { expect(field).toBe("product_id"); return this; },
        limit(value: number) { limit = value; return this; },
        gt(field: string, value: string) { expect(field).toBe("product_id"); cursor = value; return this; },
        then(resolve: (result: { data: unknown[] }) => void) {
          requests.push(`${storeId}:${cursor}`);
          const rows = Array.from({ length: 602 }, (_, n) => ({
            product_id: String(n + 1).padStart(6, "0"), store_id: storeId, ingredient_id: "rice", chain_code: "lidl",
            raw_name: "Ориз", pack_size: 1, price_eur: 1.50, source: "kzp_open_data",
          }));
          resolve({ data: rows.filter(r => r.product_id > cursor).slice(0, limit) });
        },
      };
      return request;
    });
    select.mockResolvedValue({ data: [] });
    const offers = await loadOffers([store, { ...store, id: "l2" }], "2026-12-03");
    const prices = offers.byIngredient.get("rice")!;
    expect(new Set(prices.map(q => `${q.storeId}:${q.productId}`)).size).toBe(1204);
    expect(prices).toHaveLength(1204);
    expect(requests.sort()).toEqual(["l1:", "l1:000500", "l2:", "l2:000500"]);
  });
});

import { it, expect, vi } from "vitest";
import { assembleOffers, billaReportId, loadOffers } from "../src/planner/data.js";

const db = vi.hoisted(() => vi.fn());
vi.mock("../src/supabase.js", () => ({ db, must: (r: {data: unknown}) => r.data }));

const store = { chain: "billa", id: "retailer", name: "Shop", city: "Варна", address: "Ул. Дубровник 48", externalId: "38-530" };
const alias = { id: "report", external_id: "Билла 530 ВАРНА УЛ. ДУБРОВНИК 48", city: store.city };
const item = { chain_code: "billa", product_id: "pack", ingredient_id: "rice", raw_name: "Ориз", pack_size: 1,
  store_id: "report", source: "kzp_open_data", price_eur: 1.50 };

it("requires all components of the branch identifier", () => {
  expect(billaReportId(store)).toBe(alias.external_id);
  for (const diff of [{ address: "" }, { city: "" }, { externalId: "530" }, { chain: "lidl" }]) {
    expect(billaReportId({ ...store, ...diff })).toBeNull();
  }
});

it("uses only the exact matching branch, and preserves the customer's selected ID", async () => {
  let aliases = [alias];
  const query = { eq: vi.fn().mockReturnThis(), limit: () => ({ data: aliases }) };
  db.mockReturnValue({
    from: (table: string) => ({ select: () => table === "stores" ? query : { data: [] } }),
    rpc: (name: string, params: {p_store_ids: string[]}) => name === "chain_data_fresh" ? { data: true } :
      { order: () => ({ limit: () => ({ data: params.p_store_ids[0] === "report"
        ? [item, { ...item, source: "scraper" }, { ...item, store_id: "other" }] : [] }) }) },
  });
  const read = async () => (await loadOffers([store], "2026-12-06")).byIngredient.get("rice");
  expect(await read()).toEqual([expect.objectContaining({ storeId: "retailer", source: "kzp_open_data" })]);
  expect(query.eq).toHaveBeenCalledWith("is_active", true);
  for (const invalid of [[], [alias, alias], [{ ...alias, city: "Каварна" }],
    [{ ...alias, external_id: alias.external_id + "0" }]]) {
    aliases = invalid;
    expect(await read()).toBeUndefined();
  }
});

it("does not hide an unpriced branch behind another branch of the same chain", () => {
  const other = { ...store, id: "other", name: "Other shop" };
  const offers = assembleOffers([store, other], [{ ...item, store_id: store.id }], [], []);
  expect(offers.storesWithoutPrices).toEqual([other.name]);
});

it("supplements sparse direct prices without duplicating or mutating a direct quote", async () => {
  const direct = { ...item, store_id: store.id, source: "scraper", price_eur: 2 };
  const next = { ...item, product_id: "other-pack" };
  db.mockReturnValue({
    from: (table: string) => ({ select: () => table === "stores"
      ? { eq: vi.fn().mockReturnThis(), limit: () => ({ data: [alias] }) } : { data: [] } }),
    rpc: (name: string, params: {p_store_ids: string[]}) => name === "chain_data_fresh" ? { data: true } :
      { order: () => ({ limit: () => ({ data: params.p_store_ids[0] === "report"
        ? [item, next, next, { ...item, product_id: null }] : [direct] }) }) },
  });
  const rice = (await loadOffers([store], "2026-12-06")).byIngredient.get("rice");
  expect(rice).toEqual([
    expect.objectContaining({ storeId: "retailer", productId: "pack", source: "scraper" }),
    expect.objectContaining({ storeId: "retailer", productId: "other-pack", source: "kzp_open_data" }),
  ]);
});

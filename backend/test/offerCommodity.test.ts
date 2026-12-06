import { expect, it, vi } from "vitest";
import { buildGroceryList } from "../src/domain/grocery.js";
import type { PlanDraft } from "../src/domain/types.js";
import { loadOffers, withEstimates } from "../src/planner/data.js";
import { priceNotes } from "../src/planner/generate.js";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("../src/supabase.js", async original => ({
  ...await original<typeof import("../src/supabase.js")>(), db: () => mocks,
}));

const date = "2026-12-04";
const varna = { id: "fixture-bg3400", name: "BG3400", city: "Варна", chain: "kaufland" };
const held = [
  ["00088295", "Luengo Сварен боб 570 g", "dry_beans", 0.570],
  ["20614511", "K-Bio пюре морков 190g 5м+", "carrots", 0.190],
  ["20614533", "K-Bio пюре зеленчуци,ориз,пиле 190г 5м+", "rice", 0.190],
  ["00087686", "#Селска вита баничка със сирене 120г", "white_cheese", 0.120],
] as const;
// First three are observed BG3400 forms and pack prices. Cheese is a synthetic positive control.
// The held rows are deliberately cheaper sentinel prices. No real label or past retail price is inferred.
const controls = [
  ["20273235", "Natura боб класик 1кг", "dry_beans", 1, 3.06],
  ["flyer:09702481", "Моркови (насипно)", "carrots", 1, 1.29],
  ["04000208", "Happy Agro Български ориз бисерен 1кг", "rice", 1, 1.53],
  ["fixture-brined-cheese", "Бяло саламурено сирене от щанда", "white_cheese", 1, 7.00],
] as const;
const databaseId = (i: number) => "00000000-0000-4000-a000-" + String(i+1).padStart(12, "0");
function row(i: number, title: string, key: string, size: number, price: number) {
  return { product_id: databaseId(i), raw_name: title, store_id: varna.id, chain_code: varna.chain, ingredient_id: key,
    pack_size: size, pack_unit: "kg", price_eur: price, promo_price_eur: null, loyalty_price_eur: null, valid_to: date,
    source: "kzp_open_data", sold_by_weight: false };
}
const bad = held.map(([,name,key,size], i) => row(i, name, key, size, 0.05));
const good = controls.map(([,name,key,size,price], i) => ({ ...row(4+i, name, key, size, price),
  sold_by_weight: key === "carrots" || key === "white_cheese", source: key === "carrots" ? "scraper" : "kzp_open_data" }));
const storeIds = (set: Awaited<ReturnType<typeof loadOffers>>) => [...set.byIngredient.values()].flat().map(o => o.productId);
type FixtureRow = Omit<ReturnType<typeof row>, "promo_price_eur" | "loyalty_price_eur"> & { promo_price_eur: number | null; loyalty_price_eur: number | null };
function fixture(rows: FixtureRow[], baseline: Record<string, unknown>[] = [], lookupError = false) {
  const products = [...held, ...controls].map(([external_code], i) => ({ chain_code: "kaufland", id: databaseId(i), external_code }));
  // The other retailer legitimately uses the same numeric article code for dry beans.
  products.push({ chain_code: "lidl", id: databaseId(11), external_code: "00088295" });
  mocks.rpc.mockImplementation((name: string, args: {p_store_ids: string[]}) => name === "current_offers_v2"
    ? { order: () => ({ limit: () => Promise.resolve({ data: rows.filter(r => r.store_id === args.p_store_ids[0]), error: null }) }) }
    : Promise.resolve({ data: true, error: null }));
  const codes = vi.fn((_col: string, values: string[]) => Promise.resolve(lookupError
    ? { data: null, error: { message: "identity fixture unavailable" } }
    : { data: products.filter(p => p.chain_code === "kaufland" && values.includes(p.external_code)), error: null }));
  mocks.from.mockImplementation((table: string) => {
    if (table === "baseline_prices") return { select: () => Promise.resolve({ data: baseline, error: null }) };
    expect(table).toBe("products");
    return { select: (cols: string) => { expect(cols.replaceAll(" ", "")).toBe("id,external_code"); return {
      eq: (col: string, chain: string) => { expect([col,chain]).toEqual(["chain_code","kaufland"]); return { in: codes }; },
    }; } };
  });
  return codes;
}

const ingredients = catalog();
function basket(offers: Awaited<ReturnType<typeof loadOffers>>, keys: string[]) {
  const plan: PlanDraft = { recipes: [{ id: "test", name: "fixture", mealType: "dinner", steps: [], prepMinutes: 0,
    kcalPerPortion: 0, difficulty: "novice", cuisine: "international",
    ingredients: keys.map(ingredientId => ({ ingredientId, quantityPerPortion: 100, unit: "g" })) }],
    days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "test" }] }], notes: [] };
  return buildGroceryList(plan, ingredients, offers.byIngredient, 1, date, true);
}

it("removes just the four observed commodity mismatches before shopping and keeps original pack/weight prices", async () => {
  const lookup = fixture([...bad, ...good]);
  const offers = await loadOffers([varna], date);
  expect(storeIds(offers).sort()).toEqual(good.map(r => r.product_id).sort());
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(lookup).toHaveBeenCalledWith("external_code", held.map(r => r[0]));
  expect(offers.staleChains).toEqual([]);
  const cart = basket(offers, controls.map(r => r[2]));
  expect(cart.missing).toEqual([]);
  expect(cart.late).toEqual([]);
  expect(cart.lines.map(l => l.offer.productId).sort()).toEqual(good.map(r => r.product_id).sort());
  for (const l of cart.lines) {
    const r = good.find(row => row.product_id === l.offer.productId)!;
    const quote = offers.byIngredient.get(l.ingredientId)!.find(o => o.productId === l.offer.productId)!;
    expect(quote.price).toBe(r.price_eur);
    expect(quote.packSize).toBe(r.pack_size);
    expect(l.offer.soldByWeight).toBe(r.sold_by_weight);
    expect(l.priceSource).toBe(r.source);
  }
  expect(cart.total).toBe(5.42); // €3.06 + €1.53 + €0.13 weighed carrots + €0.70 weighed cheese.
});

it("matches stable chain article plus wrong ingredient across titles; preserves unrelated sources and correct new mappings", async () => {
  const other = { ...varna, id: "fixture-other", chain: "lidl" };
  const secondBranch = { ...varna, id: "fixture-second-kaufland" };
  const instant = { ...bad[2]!, ingredient_id: "fixture_prepared_rice_meal" };
  const corrected = { ...bad[0]!, ingredient_id: "fixture_cooked_beans" };
  const sameTitleDifferentProduct = row(9, "Luengo Сварен боб 570 g", "fixture_cooked_beans", 0.57, 1.22);
  const loose = { ...good[1]!, raw_name: "Моркови за пюре", sold_by_weight: true };
  const packaged = { ...good[3]!, raw_name: "Бяло сирене за баница, вакуум", pack_size: 0.40, sold_by_weight: false };
  const otherLegit = { ...good[0]!, chain_code: other.chain, store_id: other.id, product_id: databaseId(11) };
  const renamed = { ...bad[1]!, raw_name: "Reformatted title, accents & punctuation", price_eur: 2.42 };
  fixture([renamed, { ...renamed, store_id: secondBranch.id }, instant, corrected, sameTitleDifferentProduct, loose, packaged, otherLegit]);
  const set = await loadOffers([varna, other, secondBranch], date);
  expect(storeIds(set)).not.toContain(renamed.product_id);
  for (const r of [instant, corrected, sameTitleDifferentProduct, loose, packaged, otherLegit])
    expect(set.byIngredient.get(r.ingredient_id)).toContainEqual(expect.objectContaining({ productId: r.product_id, name: r.raw_name, price: r.price_eur }));
});

it("counts no held quote as current stock and shows only an explicit estimate or a missing ingredient", async () => {
  const now = new Date().toISOString();
  const lookup = fixture(bad, [{ ingredient_id: "dry_beans", chain_code: "lidl", avg_price_per_unit: 4.50, sample_size: 12, refreshed_at: now }]);
  const raw = await loadOffers([varna], date);
  expect(raw.byIngredient.size).toBe(0);
  expect(raw.staleChains).toEqual(["kaufland"]);
  expect(raw.storesWithoutPrices).toEqual([varna.name]);
  expect(lookup).toHaveBeenCalledTimes(1);
  const estimated = withEstimates(raw, ingredients, [varna]);
  const cart = basket(estimated, ["dry_beans", "rice"]);
  expect(cart.lines).toHaveLength(1);
  expect(estimated.byIngredient.get("dry_beans")![0]).toMatchObject({ productId: null, source: "baseline", price: 4.50, promoPrice: null });
  expect(cart.lines[0]!.offer.productId).toBeNull();
  expect(cart.total).toBe(0.45);
  expect(cart.lines[0]!.priceSource).toBe("baseline");
  expect(cart.missing).toContain("rice");
  const notes = priceNotes({prefs: prefs(), offers: estimated}, ["Сух боб"]).join(" ");
  expect(notes).toContain("не са потвърдени оферти");
});

it("keeps a stale-chain aggregate separate from a held product and preserves valid promotional prices", async () => {
  const historical = { ingredient_id: "dry_beans", chain_code: "kaufland", avg_price_per_unit: 3.8,
    sample_size: 11, refreshed_at: new Date().toISOString() };
  fixture([bad[0]!], [historical]);
  const stale = await loadOffers([varna], date);
  expect(stale.byIngredient.get("dry_beans")).toMatchObject([{ productId: null, price: 3.8, source: "baseline" }]);
  expect(stale.staleChains).toEqual(["kaufland"]);
  fixture([bad[0]!, { ...good[0]!, promo_price_eur: 2.80, loyalty_price_eur: 2.60 }]);
  const fresh = await loadOffers([varna], date);
  expect(fresh.byIngredient.get("dry_beans")).toMatchObject([{ productId: databaseId(4), price: 3.06, promoPrice: 2.80, loyaltyPrice: 2.60 }]);
  expect(fresh.staleChains).toEqual([]);
});

it("does not need an identity read for unrelated groceries and surfaces a failed relevant lookup", async () => {
  const lookup = fixture([row(19, "Ябълки", "apples", 1, 2)], [], true);
  expect((await loadOffers([varna], date)).byIngredient.get("apples")).toHaveLength(1);
  expect(lookup).not.toHaveBeenCalled();
  fixture([bad[2]!], [], true);
  await expect(loadOffers([varna], date)).rejects.toThrow("identity fixture unavailable");
});

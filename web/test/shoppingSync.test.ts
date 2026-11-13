import { describe, expect, it } from "vitest";
import {
  aisleSections, applyPending, batches, parseCheckBatch, queueChange, shoppingProgress, verifiedSaving,
  MAX_CHECK_BATCH, type CheckChange, type ShoppingItem,
} from "../lib/shoppingSync";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, over: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id: id(n), display_name: `Продукт ${n}`, quantity_needed: 1, unit: "kg", packs: 1, cost_eur: 2,
  price_source: "kzp_open_data", checked: false, category: "produce", ...over,
});
const change = (n: number, checked: boolean, at: number): CheckChange => ({ id: id(n), menuId: "m", checked, at });

describe("shopping list in store walk order", () => {
  it("orders aisles as the shop is walked and sends unknown categories to the end", () => {
    const sections = aisleSections([
      item(1, { category: "pantry" }), item(2, { category: "dairy" }), item(3, { category: "produce" }),
      item(4, { category: "mystery" }), item(5, { category: null }), item(6, { category: "meat" }),
    ]);
    expect(sections.map((s) => s.code)).toEqual(["produce", "meat", "dairy", "pantry", "other"]);
    expect(sections.at(-1)!.items).toHaveLength(2);
  });
  it("keeps what is still to buy above what is already in the basket", () => {
    const [produce] = aisleSections([
      item(1, { display_name: "Ябълки", checked: true }), item(2, { display_name: "Моркови" }),
      item(3, { display_name: "Домати" }),
    ]);
    expect(produce!.items.map((i) => i.display_name)).toEqual(["Домати", "Моркови", "Ябълки"]);
    expect(produce!.remaining).toBe(2);
  });
});

describe("offline tick queue", () => {
  it("keeps one pending change per item: the latest tap", () => {
    let queue: CheckChange[] = [];
    queue = queueChange(queue, change(1, true, 10));
    queue = queueChange(queue, change(2, true, 11));
    queue = queueChange(queue, change(1, false, 12));
    expect(queue).toEqual([change(2, true, 11), change(1, false, 12)]);
  });
  it("shows local ticks on top of a server list until they are acknowledged", () => {
    const server = [item(1), item(2, { checked: true }), item(3)];
    const shown = applyPending(server, [change(1, true, 5), change(2, false, 6)]);
    expect(shown.map((i) => i.checked)).toEqual([true, false, false]);
    expect(server[0]!.checked).toBe(false); // the input is never mutated
    expect(applyPending(server, [])).toEqual(server);
  });
  it("splits a long queue into requests the endpoint accepts", () => {
    const parts = batches(Array.from({ length: 230 }, (_, n) => n));
    expect(parts.map((p) => p.length)).toEqual([100, 100, 30]);
  });
});

describe("sync request validation", () => {
  it("accepts ticks and collapses repeated ids to the last value", () => {
    const parsed = parseCheckBatch({ changes: [{ id: id(1), checked: true }, { id: id(2), checked: true }, { id: id(1), checked: false }] });
    expect(parsed).toEqual({ ok: true, changes: [{ id: id(1), checked: false }, { id: id(2), checked: true }] });
  });
  it.each([
    ["no body", null], ["no list", {}], ["empty list", { changes: [] }],
    ["not a uuid", { changes: [{ id: "1; drop table", checked: true }] }],
    ["non-boolean", { changes: [{ id: id(1), checked: "true" }] }],
    ["too many", { changes: Array.from({ length: MAX_CHECK_BATCH + 1 }, (_, n) => ({ id: id(n), checked: true })) }],
  ])("rejects %s", (_name, body) => {
    expect(parseCheckBatch(body).ok).toBe(false);
  });
});

describe("prices on the shopping screen", () => {
  it("shows a saving only for a promotion with a recorded shop price", () => {
    expect(verifiedSaving(item(1, { is_promo: true, regular_cost_eur: 3.5, cost_eur: 2.49 }))).toBe(1.01);
    expect(verifiedSaving(item(1, { is_promo: true, regular_cost_eur: 3.5, cost_eur: 2.49, price_source: "baseline" }))).toBe(0);
    expect(verifiedSaving(item(1, { is_promo: false, regular_cost_eur: 3.5, cost_eur: 2.49 }))).toBe(0);
    expect(verifiedSaving(item(1, { is_promo: true, regular_cost_eur: null }))).toBe(0);
  });
  it("sums only recorded prices for what is left and counts the rest separately", () => {
    const progress = shoppingProgress([
      item(1, { cost_eur: 2.1 }), item(2, { cost_eur: 3.2, checked: true }),
      item(3, { cost_eur: 9, price_source: "baseline" }), item(4, { cost_eur: 1.15 }),
    ]);
    expect(progress).toEqual({ done: 1, total: 4, remainingVerifiedEur: 3.25, remainingUnpriced: 1 });
  });
});

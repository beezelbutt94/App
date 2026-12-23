import { describe, expect, it } from "vitest";
import {
  aisleSections, applyPending, batches, parseCheckBatch, queueChange, shoppingProgress,
  MAX_CHECK_BATCH, type CheckChange,
} from "../lib/shoppingSync";
import type { ListItem } from "../lib/ingredientList";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, over: Partial<ListItem> = {}): ListItem => ({
  id: id(n), name: `Продукт ${n}`, quantity_needed: 1, unit: "kg", checked: false, category: "produce", ...over,
});
const change = (n: number, checked: boolean, at: number): CheckChange => ({ id: id(n), menuId: "m", checked, at });

describe("shopping list sections", () => {
  it("orders the sections and sends unknown categories to the end", () => {
    const sections = aisleSections([
      item(1, { category: "pantry" }), item(2, { category: "dairy" }), item(3, { category: "produce" }),
      item(4, { category: "mystery" }), item(5, { category: null }), item(6, { category: "meat" }),
    ]);
    expect(sections.map((s) => s.code)).toEqual(["produce", "meat", "dairy", "pantry", "other"]);
    expect(sections.at(-1)!.items).toHaveLength(2);
  });
  it("keeps what is still to buy above what is already bought", () => {
    const [produce] = aisleSections([
      item(1, { name: "Ябълки", checked: true }), item(2, { name: "Моркови" }),
      item(3, { name: "Домати" }),
    ]);
    expect(produce!.items.map((i) => i.name)).toEqual(["Домати", "Моркови", "Ябълки"]);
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

describe("progress on the shopping screen", () => {
  it("counts the bought lines and nothing else", () => {
    expect(shoppingProgress([item(1), item(2, { checked: true }), item(3), item(4, { checked: true })])).toEqual({ done: 2, total: 4 });
    expect(shoppingProgress([])).toEqual({ done: 0, total: 0 });
  });
});

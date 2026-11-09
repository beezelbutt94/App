import { describe, expect, it } from "vitest";
import {
  NIL_RECIPE_ID, MAX_PAGE_SIZE, catalogPage, catalogPageSize, catalogSinceEpoch,
  decodeCatalogCursor, encodeCatalogCursor, safeCatalogEpoch,
  type CatalogChange,
} from "../src/domain/catalogSync.js";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const c = "33333333-3333-4333-8333-333333333333";
const v = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const make = (epoch: number, recipe_id: string, action: "upsert" | "delete" = "upsert"): CatalogChange => ({
  epoch, recipe_id, action, recipe_version_id: action === "upsert" ? v : null,
});

describe("offline catalog snapshot cursors", () => {
  it("round-trips an opaque cursor with the pinned snapshot epoch", () => {
    const input = { snapshotEpoch: 100, epoch: 42, recipeId: a };
    expect(decodeCatalogCursor(encodeCatalogCursor(input))).toEqual(input);
  });
  it("allows the initial nil UUID and empty catalog", () => {
    const first = { snapshotEpoch: 0, epoch: 0, recipeId: NIL_RECIPE_ID };
    expect(decodeCatalogCursor(encodeCatalogCursor(first))).toEqual(first);
    expect(catalogPage([], 50, 0)).toEqual({
      items: [], snapshot_epoch: 0, next_cursor: null,
    });
  });
  it("rejects forged, excessively long or noncanonical cursor payloads", () => {
    const malformed = ["", "#", "x".repeat(300), Buffer.from("{}").toString("base64url"),
      Buffer.from(JSON.stringify({ snapshotEpoch: 1, epoch: 3, recipeId: a })).toString("base64url"),
      Buffer.from(JSON.stringify({ snapshotEpoch: -1, epoch: 0, recipeId: a })).toString("base64url"),
      Buffer.from(JSON.stringify({ snapshotEpoch: 1, epoch: 0, recipeId: "not-a-uuid" })).toString("base64url"),
    ];
    for (const value of malformed) expect(() => decodeCatalogCursor(value)).toThrow();
  });
  it("parses bounded positive page sizes and safe epoch numbers", () => {
    expect(catalogPageSize(null)).toBe(50);
    expect(catalogPageSize("1")).toBe(1);
    expect(catalogPageSize(String(MAX_PAGE_SIZE))).toBe(100);
    for (const val of ["0", "101", "-1", "2.2", "foo", "001", "1e3"]) {
      expect(() => catalogPageSize(val)).toThrow();
    }
    expect(safeCatalogEpoch("1024")).toBe(1024);
    for (const value of [NaN, Infinity, -2, "999999999999999999999", "abc", null]) {
      expect(() => safeCatalogEpoch(value)).toThrow();
    }
  });
  it("supports incremental sync from the last fully committed epoch", () => {
    expect(catalogSinceEpoch(null)).toBe(0);
    expect(catalogSinceEpoch("0")).toBe(0);
    expect(catalogSinceEpoch("42")).toBe(42);
    expect(catalogSinceEpoch("9007199254740991")).toBe(Number.MAX_SAFE_INTEGER);
    for (const invalid of ["", "00", "042", "-1", "2.5", "1e5",
      "abc", " 42 ", "9007199254740992"]) {
      expect(() => catalogSinceEpoch(invalid), invalid).toThrow();
    }
    const full = [make(1, a), make(2, b), make(3, c, "delete")];
    const since2 = full.filter(x => x.epoch > catalogSinceEpoch("2"));
    const page = catalogPage(since2, 50, 3);
    expect(page.items).toEqual([make(3, c, "delete")]);
    expect(page.next_cursor).toBeNull();
  });
  it("paginates an immutable snapshot and includes tombstones without losing an event", () => {
    const rows = [make(1,a), make(2,b), make(3,c,"delete")];
    const first = catalogPage(rows, 2, 3);
    expect(first.items.map(x => x.epoch)).toEqual([1,2]);
    expect(first.next_cursor).not.toBeNull();
    expect(decodeCatalogCursor(first.next_cursor!)).toEqual({
      snapshotEpoch: 3, epoch: 2, recipeId: b,
    });
    const second = catalogPage(rows.slice(2), 2, 3);
    expect(second.items).toEqual([make(3,c,"delete")]);
    expect(second.next_cursor).toBeNull();
  });
  it("fails closed if a change leaks an unpublished or malformed version reference", () => {
    expect(() => catalogPage([{
      epoch: 1, recipe_id: a, recipe_version_id: null, action: "upsert",
    }], 1, 1)).toThrow("invalid_catalog_change");
    expect(() => catalogPage([{
      epoch: 2, recipe_id: a, recipe_version_id: v, action: "delete",
    }], 1, 2)).toThrow("invalid_catalog_change");
    expect(() => catalogPage([make(5,a)], 1, 3)).toThrow("invalid_catalog_change");
  });
});

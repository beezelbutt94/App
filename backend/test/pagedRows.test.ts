import { describe, expect, it } from "vitest";
import { loadAllRows, PAGE_ROWS } from "../src/pagedRows.js";

/** A table of `total` rows behind an API that returns at most `cap` rows per response, like PostgREST max-rows. */
function table(total: number, cap: number) {
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + cap, total);
    return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null };
  };
  return { page, calls };
}

describe("loading every row past the API's per-response cap", () => {
  it("returns all rows of a ledger larger than one page, in order", async () => {
    const { page } = table(2500, 1000);
    const rows = await loadAllRows(page, "load ledger");
    expect(rows).toHaveLength(2500);
    expect(rows[0]).toBe(0);
    expect(rows[2499]).toBe(2499);
  });

  it("still reads everything when the server caps responses below the page size", async () => {
    const { page, calls } = table(1200, 500);
    expect(await loadAllRows(page, "load ledger")).toHaveLength(1200);
    expect(calls[0]).toEqual([0, PAGE_ROWS - 1]);
  });

  it("returns an empty list for an empty table and fails closed on errors or runaway tables", async () => {
    expect(await loadAllRows(table(0, 1000).page, "load ledger")).toEqual([]);
    await expect(loadAllRows(async () => ({ data: null, error: { message: "boom" } }), "load ledger")).rejects.toThrow("load ledger: boom");
    await expect(loadAllRows(table(5000, 1000).page, "load ledger", 3000)).rejects.toMatchObject({ status: 503 });
  });
});

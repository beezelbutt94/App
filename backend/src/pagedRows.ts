/**
 * Reads every row of an ordered query in pages. PostgREST caps each response (Supabase "max rows", 1000 by default), so
 * a single `.limit(n)` above the cap silently returns only the first page; totals computed from that would be wrong.
 * `page(from, to)` must apply a stable order (ending in a unique column) and `.range(from, to)`.
 */
import { HttpError } from "./http.js";

export const PAGE_ROWS = 1000;

export async function loadAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  what: string,
  maxRows = 200_000,
): Promise<T[]> {
  const rows: T[] = [];
  // Stop on an empty page rather than a short one: a server cap below PAGE_ROWS still pages through everything.
  for (let from = 0; ; from = rows.length) {
    if (from >= maxRows) throw new HttpError(503, "too_many_rows", `${what}: more than ${maxRows} rows`);
    const result = await page(from, from + PAGE_ROWS - 1);
    if (result.error) throw new Error(`${what}: ${result.error.message}`);
    const batch = result.data ?? [];
    if (!batch.length) return rows;
    rows.push(...batch);
  }
}

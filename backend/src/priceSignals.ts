// A missing feed cannot be treated as fresh simply because all remaining
// feeds returned true. This roster covers ingested feeds, not brochure links.
const expected = ["billa", "cba", "fantastico", "kaufland", "kome", "lidl", "metro", "minimart", "patsoni", "tmarket"];
export function priceSignals(values: Record<string, unknown>, unavailable: unknown = []) {
  const failed = new Set(Array.isArray(unavailable) ? unavailable : []);
  const all = [...new Set([...expected, ...Object.keys(values)])];
  const missing = all.filter(c => failed.has(c) || typeof values[c] !== "boolean");
  const stale = all.filter(c => !failed.has(c) && values[c] === false);
  return { missing, stale, fresh: missing.length === 0 && stale.length === 0 };
}

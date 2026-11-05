/** Search terms are treated as literal text, not PostgREST ILIKE patterns. */
export function cleanStoreOrPantrySearch(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 70).replace(/[%_\\]/g, "");
}

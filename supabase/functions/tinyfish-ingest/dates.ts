/**
 * Promotion dates sent to the TinyFish intake, free of runtime-specific imports so the Edge Function (Deno) and the
 * backend's vitest suite (Node) share it.
 */

/** A real calendar day written as YYYY-MM-DD: "2026-11-31" and "2026-02-29" are refused before they reach Postgres. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

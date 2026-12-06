import { describe, expect, it } from "vitest";
import { isCalendarDate } from "../../supabase/functions/tinyfish-ingest/dates.ts";

describe("promotion dates accepted by the TinyFish intake", () => {
  it("accepts real calendar days", () => {
    for (const day of ["2026-11-30", "2028-02-29", "2026-12-31"]) expect(isCalendarDate(day), day).toBe(true);
  });

  it("refuses days that do not exist and anything that is not YYYY-MM-DD", () => {
    for (const day of ["2026-11-31", "2026-02-29", "2026-13-01", "2026-00-10", "2026-1-5", "05.11.2026", "", null, 20261105]) {
      expect(isCalendarDate(day), String(day)).toBe(false);
    }
  });
});

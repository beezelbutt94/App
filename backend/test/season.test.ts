import { describe, expect, it } from "vitest";
import { orthodoxEaster, publicHolidays, recentPublicHoliday, seasonalContext } from "../src/domain/season.js";

describe("season", () => {
  it("computes Orthodox Easter", () => {
    expect(orthodoxEaster(2025)).toBe("2025-04-20");
    expect(orthodoxEaster(2026)).toBe("2026-04-12");
    expect(orthodoxEaster(2027)).toBe("2027-05-02");
  });

  it("names the season and the holidays inside the plan", () => {
    const lines = seasonalContext("2026-12-21", 7);
    expect(lines[0]).toContain("winter");
    expect(lines.join("\n")).toContain("day 3 (2026-12-24): Christmas Eve");
    expect(lines.join("\n")).toContain("day 4 (2026-12-25): Christmas");
    expect(lines.join("\n")).not.toContain("Никулден");
  });

  it("handles plans across the new year and plans without holidays", () => {
    expect(seasonalContext("2026-12-30", 5).join("\n")).toContain("day 2 (2027-01-01): New Year");
    expect(seasonalContext("2026-07-06", 7)).toHaveLength(1);
  });
});

describe("public holidays", () => {
  it("includes the fixed days and Easter Friday to Monday", () => {
    const days = publicHolidays(2026);
    expect(days).toContain("2026-03-03");
    expect(days).toContain("2026-09-22");
    expect(days).toEqual(expect.arrayContaining(["2026-04-10", "2026-04-11", "2026-04-12", "2026-04-13"]));
    expect(days).toHaveLength(14);
  });

  it("finds a holiday on the day or in the two days before", () => {
    expect(recentPublicHoliday("2026-12-27")).toBe("2026-12-26");
    expect(recentPublicHoliday("2026-03-05")).toBe("2026-03-03");
    expect(recentPublicHoliday("2026-03-06")).toBeNull();
    expect(recentPublicHoliday("2027-01-01")).toBe("2027-01-01");
  });
});

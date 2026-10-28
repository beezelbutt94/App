import { describe, expect, it } from "vitest";
import { orthodoxEaster, seasonalContext } from "../src/domain/season.js";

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

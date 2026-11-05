import { describe, expect, it } from "vitest";
import { focusDay, todayInSofia } from "../lib/todayOverview";

const plan = {
  recipes: [
    { id: "r1", name: "Пиле със зеленчуци", prep_minutes: 25, steps: ["Сготви"] },
    { id: "r2", name: "Леща", prep_minutes: 30, steps: ["Свари"] },
  ],
  days: [
    { day: 0, meals: [{ meal_type: "dinner", recipe_id: "r1" }] },
    { day: 1, meals: [{ meal_type: "lunch", recipe_id: "r2" }] },
  ],
};

describe("Everyday view over persisted menu", () => {
  it("reads the real current-day meal and recipe rather than inventing one", () => {
    expect(focusDay(plan, "2026-11-04", "2026-11-05")).toEqual({
      kind: "today", date: "2026-11-05",
      meals: [{ kind: "lunch", title: "Леща", steps: ["Свари"], minutes: 30 }],
    });
  });
  it("labels a future plan as upcoming instead of today's food", () => {
    const result = focusDay(plan, "2026-11-08", "2026-11-05");
    expect(result).toMatchObject({ kind: "upcoming", date: "2026-11-08" });
  });
  it("does not present an expired menu as an active plan", () => {
    expect(focusDay(plan, "2026-11-01", "2026-11-05")).toEqual({ kind: "finished" });
  });
  it("handles missing, malformed or legacy data without a fake meal", () => {
    expect(focusDay(null, "2026-11-05", "2026-11-05")).toEqual({ kind: "unavailable" });
    expect(focusDay({}, "2026-11-05", "2026-11-05")).toEqual({ kind: "unavailable" });
    expect(focusDay(plan, "2026-02-30", "2026-11-05")).toEqual({ kind: "unavailable" });
    expect(focusDay(plan, "2026-11-05", "bad-date")).toEqual({ kind: "unavailable" });
  });
  it("uses the Sofia calendar day, not the Vercel UTC day, across DST changes", () => {
    expect(todayInSofia(new Date("2026-11-04T22:30:00Z"))).toBe("2026-11-05");
    expect(todayInSofia(new Date("2026-03-28T22:30:00Z"))).toBe("2026-03-29");
  });
  it("keeps an empty scheduled day empty", () => {
    const result = focusDay({ recipes: [], days: [{ day: 0, meals: [] }] }, "2026-11-05", "2026-11-05");
    expect(result).toEqual({ kind: "today", date: "2026-11-05", meals: [] });
  });
});

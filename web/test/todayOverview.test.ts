import { describe, expect, it } from "vitest";
import { focusDay, todayInSofia, chooseRelevantMenu } from "../lib/todayOverview";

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
      meals: [{ recipeId: "r2", kind: "lunch", title: "Леща", steps: ["Свари"], minutes: 30 }],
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
  it("prefers the ready menu covering today, not merely the newest created one", () => {
    const menus = [
      { id: "future", status: "ready", start_date: "2026-11-12", days: 7 },
      { id: "today", status: "ready", start_date: "2026-11-02", days: 7 },
      { id: "old", status: "ready", start_date: "2026-10-15", days: 7 },
    ];
    expect(chooseRelevantMenu(menus, "2026-11-05")?.id).toBe("today");
  });
  it("prefers the nearest upcoming plan when nothing covers today", () => {
    const menus = [
      { id: "later", status: "ready", start_date: "2026-11-20", days: 7 },
      { id: "nearer", status: "ready", start_date: "2026-11-08", days: 7 },
      { id: "old", status: "ready", start_date: "2026-10-01", days: 7 },
    ];
    expect(chooseRelevantMenu(menus, "2026-11-05")?.id).toBe("nearer");
    expect(chooseRelevantMenu([], "2026-11-05")).toBeUndefined();
  });
  it("excludes failed menus and plans with invalid dates", () => {
    const menus = [
      { id: "bad", status: "failed", start_date: "2026-11-05", days: 7 },
      { id: "invalid", status: "ready", start_date: "2026-02-30", days: 7 },
      { id: "good", status: "ready", start_date: "2026-11-05", days: 7 },
    ];
    expect(chooseRelevantMenu(menus, "2026-11-05")?.id).toBe("good");
  });

  it("keeps an empty scheduled day empty", () => {
    const result = focusDay({ recipes: [], days: [{ day: 0, meals: [] }] }, "2026-11-05", "2026-11-05");
    expect(result).toEqual({ kind: "today", date: "2026-11-05", meals: [] });
  });
});

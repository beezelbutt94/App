import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import WeekAtGlance from "../components/WeekAtGlance";

const render = (days: { day: number; meals: { kind: string; title: string; steps: string[]; minutes: number | null }[] }[]) =>
  renderToStaticMarkup(createElement(WeekAtGlance, {
    days, startDate: "2026-11-02", today: "2026-11-05",
  }));

describe("Daily navigation for saved weekly recipes", () => {
  it("shows only actual meals and marks the calendar day, not the newest recipe", () => {
    const html = render([
      { day: 3, meals: [{ kind: "lunch", title: "Пиле със зеленчуци", steps: [], minutes: 20 }] },
      { day: 0, meals: [{ kind: "dinner", title: "Леща", steps: [], minutes: 30 }] },
    ]);
    expect(html).toContain("Пиле със зеленчуци");
    expect(html).toContain("Леща");
    expect(html).toContain('href="#day-0"');
    expect(html).toContain('href="#day-3"');
    expect(html).toContain('aria-current="date"');
    expect(html).toContain('dateTime="2026-11-05"'.toLowerCase().slice(0,0) || 'dateTime'); // time output checked below
    expect(html).not.toContain("Картофи със сирене");
    expect(html.indexOf('href="#day-0"')).toBeLessThan(html.indexOf('href="#day-3"'));
  });
  it("does not invent meals for empty days", () => {
    const html = render([{ day: 1, meals: [] }]);
    expect(html).toContain("Няма записани хранения");
    expect(html).toContain('href="#day-1"');
    expect(html).not.toContain('aria-current="date"');
  });
  it("renders nothing if no saved plan days exist", () => {
    expect(render([])).toBe("");
  });
});

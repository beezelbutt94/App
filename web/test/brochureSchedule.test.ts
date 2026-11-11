import { describe, expect, it } from "vitest";
import { brochureState, nextCheck, refreshPlan, shortDay, type Brochure } from "../lib/brochureSchedule";

const TODAY = "2026-11-11";
const b = (id: string, shop: string, from: string | null, to: string | null): Brochure =>
  ({ id, title: `Брошура ${id}`, source_label: shop, source_url: "https://example.bg/" + id, valid_from: from, valid_to: to });

describe("brochure refresh schedule", () => {
  it("classifies a brochure by its dates", () => {
    expect(brochureState(b("1", "Lidl", "2026-11-09", "2026-11-15"), TODAY)).toBe("active");
    expect(brochureState(b("2", "Lidl", "2026-11-09", "2026-11-12"), TODAY)).toBe("ending");
    expect(brochureState(b("3", "Lidl", "2026-11-09", "2026-11-11"), TODAY)).toBe("ending");
    expect(brochureState(b("4", "Lidl", "2026-11-16", "2026-11-22"), TODAY)).toBe("upcoming");
    expect(brochureState(b("5", "Lidl", "2026-11-02", "2026-11-10"), TODAY)).toBe("expired");
    expect(brochureState(b("6", "Lidl", null, null), TODAY)).toBe("active");
  });
  it("checks again the day after a brochure ends, on the first day of an upcoming one, daily without an end", () => {
    expect(nextCheck(b("1", "Lidl", "2026-11-09", "2026-11-15"), TODAY)).toBe("2026-11-16");
    expect(nextCheck(b("4", "Lidl", "2026-11-16", "2026-11-22"), TODAY)).toBe("2026-11-16");
    expect(nextCheck(b("6", "Lidl", null, null), TODAY)).toBe(TODAY);
    expect(nextCheck(b("7", "Lidl", "2026-11-25", "2026-11-30"), "2026-11-30")).toBe("2026-12-01"); // month end
    expect(nextCheck(b("8", "Lidl", "2026-12-28", "2026-12-31"), "2026-12-30")).toBe("2027-01-01"); // year end
  });
  it("plans per shop: due shops first, then the nearest change; expired brochures are dropped", () => {
    const plan = refreshPlan([
      b("k1", "Kaufland", "2026-11-09", "2026-11-15"), b("k2", "Kaufland", "2026-11-16", "2026-11-22"),
      b("l1", "Lidl", "2026-11-09", "2026-11-12"),
      b("b1", "BILLA", "2026-11-01", "2026-11-08"), b("b2", "BILLA", "2026-11-20", "2026-11-26"),
      b("m1", "METRO", "2026-10-01", "2026-10-31"),
    ], TODAY);
    expect(plan.map((p) => [p.shop, p.nextCheck, p.due])).toEqual([
      ["BILLA", TODAY, true],            // nothing running: a new brochure is already due
      ["Lidl", "2026-11-13", false],
      ["Kaufland", "2026-11-16", false], // both its end and its next start fall on the 16th
    ]);
    expect(plan.find((p) => p.shop === "BILLA")!.brochures.map((x) => x.id)).toEqual(["b2"]);
    expect(plan.some((p) => p.shop === "METRO")).toBe(false);
  });
  it("ignores malformed dates instead of inventing a schedule", () => {
    expect(brochureState(b("x", "CBA", "soon", "2026-13-45"), TODAY)).toBe("active");
    expect(nextCheck(b("x", "CBA", "soon", "2026-13-45"), TODAY)).toBe(TODAY);
  });
  it("formats days for Bulgarian copy", () => {
    expect(shortDay("2026-11-16")).toBe("16.11");
  });
});

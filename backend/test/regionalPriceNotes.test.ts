import { describe, expect, it } from "vitest";
import { priceNotes } from "../src/planner/generate.js";

const inputs = {
  prefs: { locale: "bg" },
  offers: {
    byIngredient: new Map(),
    staleChains: [],
    regionalPriceCity: "Варна",
    regionalEstimatedIngredients: ["potatoes", "eggs"],
  },
} as unknown as Parameters<typeof priceNotes>[0];

describe("regional price warning provenance", () => {
  it("does not report regional estimates if none was purchased", () => {
    expect(priceNotes(inputs, ["Кисело мляко"], ["yogurt"]).some((n) =>
      n.includes("регионални"))).toBe(false);
  });

  it("only counts regional estimates actually purchased", () => {
    const notes = priceNotes(inputs, ["Картофи", "Кисело мляко"], ["potatoes", "yogurt"]);
    expect(notes.some((n) => n.includes("Варна") && n.includes("(1 продукта)"))).toBe(true);
    expect(notes.some((n) => n.includes("(2 продукта)"))).toBe(false);
  });
});

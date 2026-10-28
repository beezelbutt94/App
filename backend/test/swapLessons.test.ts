import { describe, expect, it } from "vitest";
import { swapLessons, type PastSwap } from "../src/domain/swapLessons.js";

const swap = (reason: PastSwap["reason"], oldRecipeName: string): PastSwap => ({ reason, oldRecipeName, oldDifficulty: "moderate" });

describe("learning from swaps", () => {
  it("bans dishes rejected for their taste, once each", () => {
    const lessons = swapLessons([swap("dislike_taste", "Леща чорба"), swap("dislike_taste", "Леща чорба"), swap("dislike_taste", "Таратор")]);
    expect(lessons).toEqual(["They rejected these dishes for their taste; do not serve them or close variations: Леща чорба; Таратор."]);
  });

  it("turns repeated 'too hard' and 'too expensive' swaps into rules, but not a single one", () => {
    expect(swapLessons([swap("too_difficult", "Мусака"), swap("too_expensive", "Сьомга")])).toEqual([]);
    const lessons = swapLessons([
      swap("too_difficult", "Мусака"), swap("too_difficult", "Баница"),
      swap("too_expensive", "Сьомга"), swap("too_expensive", "Телешко"), swap("too_expensive", "Агнешко"),
    ]);
    expect(lessons).toHaveLength(2);
    expect(lessons[0]).toContain("2 meals for being too hard to cook (Мусака; Баница)");
    expect(lessons[1]).toContain("3 meals for being too expensive");
  });

  it("says nothing without swaps", () => {
    expect(swapLessons([])).toEqual([]);
  });
});

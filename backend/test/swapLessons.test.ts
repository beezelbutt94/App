import { describe, expect, it } from "vitest";
import { swapLessons, type PastSwap } from "../src/domain/swapLessons.js";

const swap = (reason: PastSwap["reason"], oldRecipeName: string): PastSwap => ({ reason, oldRecipeName, oldDifficulty: "moderate" });

describe("learning from swaps", () => {
  it("bans dishes rejected for their taste, once each", () => {
    const lessons = swapLessons([swap("dislike_taste", "Леща чорба"), swap("dislike_taste", "Леща чорба"), swap("dislike_taste", "Таратор")]);
    expect(lessons).toEqual(["They rejected these dishes for their taste; do not serve them or close variations: Леща чорба; Таратор."]);
  });

  it("turns repeated 'too hard' swaps into a rule, but not a single one", () => {
    expect(swapLessons([swap("too_difficult", "Мусака")])).toEqual([]);
    const lessons = swapLessons([swap("too_difficult", "Мусака"), swap("too_difficult", "Баница")]);
    expect(lessons).toHaveLength(1);
    expect(lessons[0]).toContain("2 meals for being too hard to cook (Мусака; Баница)");
  });

  it("learns nothing about money from 'too expensive' swaps of older menus", () => {
    const lessons = swapLessons([swap("too_expensive", "Сьомга"), swap("too_expensive", "Телешко"), swap("too_expensive", "Агнешко")]);
    expect(lessons).toEqual([]);
    expect(swapLessons([swap("too_expensive", "Сьомга"), swap("dislike_taste", "Таратор")]).join(" ")).not.toMatch(/expensive|cheap|budget/i);
  });

  it("says nothing without swaps", () => {
    expect(swapLessons([])).toEqual([]);
  });
});

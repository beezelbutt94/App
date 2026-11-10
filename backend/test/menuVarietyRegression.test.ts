import { expect, it } from "vitest";
import { menuVarietyProblems } from "../src/domain/planningQuality.js";
import type { PlanDraft } from "../src/domain/types.js";

function plan(dishes: string[][]): PlanDraft {
  return {
    recipes: [],
    days: dishes.map((mealIds, day) => ({
      day,
      meals: mealIds.map((recipeId, index) => ({
        mealType: index === 0 ? "lunch" as const : "dinner" as const,
        recipeId,
      })),
    })),
    notes: [],
  };
}

it("rejects the same dish on adjacent days even across lunch and dinner", () => {
  expect(menuVarietyProblems(plan([
    ["lunch:fish-plakia", "dinner:soup"],
    ["lunch:beans", "dinner:fish-plakia"],
    ["lunch:rice", "dinner:chicken"],
    ["lunch:potatoes", "dinner:salad"],
    ["lunch:stew", "dinner:eggs"],
    ["lunch:bulgur", "dinner:peppers"],
  ])).some((problem) => problem.includes("fish-plakia"))).toBe(true);
});

it("rejects a dish repeated three times in a six-day menu", () => {
  expect(menuVarietyProblems(plan([
    ["lunch:hake", "dinner:rice"],
    ["lunch:beans", "dinner:vegetables"],
    ["lunch:hake", "dinner:chicken"],
    ["lunch:bulgur", "dinner:soup"],
    ["lunch:hake", "dinner:peppers"],
    ["lunch:potatoes", "dinner:eggs"],
  ])).some((problem) => problem.includes("hake"))).toBe(true);
});

it("accepts a different dish each day and handles short menus without weekly cap", () => {
  expect(menuVarietyProblems(plan([
    ["lunch:fish", "dinner:rice"],
    ["lunch:beans", "dinner:vegetables"],
    ["lunch:chicken", "dinner:soup"],
    ["lunch:bulgur", "dinner:meatballs"],
    ["lunch:peppers", "dinner:potatoes"],
    ["lunch:stew", "dinner:eggs"],
  ]))).toEqual([]);
  expect(menuVarietyProblems(plan([["lunch:fish"], ["lunch:fish"]]))).toEqual([]);
});

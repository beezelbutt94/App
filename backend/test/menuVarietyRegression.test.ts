import { expect, it } from "vitest";
import { menuPolicyProblems, menuVarietyProblems } from "../src/domain/planningQuality.js";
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

it("accepts a different dish each day and rejects repeats even in short menus", () => {
  expect(menuVarietyProblems(plan([
    ["lunch:fish", "dinner:rice"],
    ["lunch:beans", "dinner:vegetables"],
    ["lunch:chicken", "dinner:soup"],
    ["lunch:bulgur", "dinner:meatballs"],
    ["lunch:peppers", "dinner:potatoes"],
    ["lunch:stew", "dinner:eggs"],
  ]))).toEqual([]);
  expect(menuVarietyProblems(plan([["lunch:fish"], ["lunch:fish"]]))).toHaveLength(1);
});

it("rejects renamed clones and non-Bulgarian AI dishes even with a forged recipe-book ID", () => {
  const draft = plan([["one"], ["book-two"]]);
  const first: PlanDraft["recipes"][number] = {
    name: "Картофи", id: "one", cuisine: "bulgarian", mealType: "lunch", steps: ["Изпечете."],
    kcalPerPortion: 250, difficulty: "novice", prepMinutes: 35,
    ingredients: [{ ingredientId: "potatoes", quantityPerPortion: 300, unit: "g" }],
  };
  draft.recipes = [first, { ...first, name: "На фурна", id: "book-two", cuisine: "international" }];
  expect(menuPolicyProblems(draft)).toHaveLength(2);
  draft.recipes[1]!.steps = ["Сварете."];
  draft.recipes[1]!.name = "КАРТОФИ!";
  expect(menuVarietyProblems(draft)).toHaveLength(1);
});

import { describe, expect, it } from "vitest";
import { CHILD_FOODS, childStage, directionsUrl, goals, styles, validatePreferences } from "../lib/onboarding";

const base = {
  diet: "omnivore", budget_eur: 120, timeframe_days: 7, household_adults: 2, household_children: 0, children_ages: [] as number[],
  allergies: [] as string[], preferred_store_ids: ["11111111-1111-4111-8111-111111111111"], excluded_ingredients: [] as string[], meals_per_day: 3,
};
const save = (change: Record<string, unknown>) => validatePreferences({ ...base, ...change }, ["milk"]);

describe("menu goal, style and tofu", () => {
  it("defaults to a balanced menu without tofu for clients that send nothing new", () => {
    expect(save({})).toMatchObject({ menu_goal: "balanced", menu_style: "balanced", allow_tofu: false, children_months: [], child_dislikes: [] });
  });

  it("accepts every offered goal and style and nothing else", () => {
    for (const goal of Object.keys(goals)) expect(save({ menu_goal: goal }).menu_goal).toBe(goal);
    for (const style of Object.keys(styles)) expect(save({ menu_style: style }).menu_style).toBe(style);
    expect(() => save({ menu_goal: "bulk" })).toThrow();
    expect(() => save({ menu_style: "detox" })).toThrow();
    expect(() => save({ menu_goal: 3 })).toThrow();
    expect(save({ allow_tofu: true }).allow_tofu).toBe(true);
    expect(() => save({ allow_tofu: "yes" })).toThrow();
  });
});

describe("children by age", () => {
  it("decides how a child eats exactly like the planner does", () => {
    expect(childStage(0, 5)).toBe("milk_only");
    expect(childStage(0, 6)).toBe("baby");
    expect(childStage(0)).toBe("milk_only");
    expect(childStage(1, 0)).toBe("toddler");
    expect(childStage(2, 11)).toBe("toddler");
    expect(childStage(3, 0)).toBe("child");
  });

  it("requires the months of a baby instead of guessing them", () => {
    expect(() => save({ household_children: 1, children_ages: [0] })).toThrow("месеците");
    expect(() => save({ household_children: 1, children_ages: [0], children_months: [12] })).toThrow();
    expect(() => save({ household_children: 1, children_ages: [0], children_months: [3, 4] })).toThrow();
    expect(save({ household_children: 1, children_ages: [0], children_months: [3] }).children_months).toEqual([3]);
  });

  it("stores months only for children under one", () => {
    const saved = save({ household_children: 3, children_ages: [0, 2, 8], children_months: [9, 7, 5], child_menu_notice: true });
    expect(saved.children_months).toEqual([9, 0, 0]);
  });

  it("asks the adult to read the notice before a baby or toddler menu is saved", () => {
    expect(() => save({ household_children: 1, children_ages: [0], children_months: [8] })).toThrow("бележката");
    expect(() => save({ household_children: 1, children_ages: [2] })).toThrow("бележката");
    expect(save({ household_children: 1, children_ages: [2], child_menu_notice: true }).children_ages).toEqual([2]);
    // Milk-only babies and children from three need no notice: nothing separate is planned for them.
    expect(save({ household_children: 2, children_ages: [0, 6], children_months: [2, 0] }).household_children).toBe(2);
  });

  it("keeps the children's checklist to known foods and to households with a child of three or older", () => {
    const hake = { household_children: 1, children_ages: [5], child_dislikes: ["hake", "mushrooms", "hake"] };
    expect(save(hake).child_dislikes).toEqual(["hake", "mushrooms"]);
    expect(() => save({ ...hake, child_dislikes: ["onions"] })).toThrow();
    expect(() => save({ ...hake, child_dislikes: ["x'; drop table"] })).toThrow();
    expect(save({ household_children: 1, children_ages: [1], child_menu_notice: true, child_dislikes: ["hake"] }).child_dislikes).toEqual([]);
    expect(save({ child_dislikes: ["hake"] }).child_dislikes).toEqual([]);
  });

  it("offers a checklist without duplicate foods", () => {
    const ids = CHILD_FOODS.flatMap((f) => f.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(CHILD_FOODS.map((f) => f.key)).size).toBe(CHILD_FOODS.length);
  });
});

describe("directions to a store", () => {
  it("uses the coordinates when the store has them", () => {
    expect(directionsUrl({ name: "Lidl", lat: 43.2141, lng: 27.9147 })).toBe("https://www.google.com/maps/dir/?api=1&destination=43.2141%2C27.9147");
  });

  it("falls back to the name and address, safely encoded", () => {
    const url = directionsUrl({ name: "BILLA & Co", address: "бул. Сливница 5", city: "Варна", lat: null, lng: null });
    expect(url.startsWith("https://www.google.com/maps/dir/?api=1&destination=")).toBe(true);
    expect(decodeURIComponent(url.split("destination=")[1]!)).toBe("BILLA & Co, бул. Сливница 5, Варна");
    expect(url).not.toContain(" ");
    expect(url).not.toContain("&Co");
  });
});

import { planNotes, projectLittleOnes } from "../lib/mealPlanView";

describe("showing the children's menu and the planner's notes", () => {
  const recipe = { id: "baby-carrot-potato", name: "Пюре от морков и картоф (бебе)", meal_type: "lunch", prep_minutes: 25, steps: ["Сварете.", "Пасирайте."],
    ingredients: [{ ingredient_id: "carrots", name: "Моркови", quantity_household: 120, unit: "g" }] };
  const menu = { stage: "baby", children: 2, from_months: 7, notes: ["Бебешкото меню е ориентировъчно."], recipes: [recipe],
    days: [{ day: 0, meals: [{ meal_type: "lunch", recipe_id: "baby-carrot-potato" }] }] };

  it("projects the stored baby menu with quantities for those children", () => {
    const [view] = projectLittleOnes({ recipes: [], days: [], little_ones: [menu] });
    expect(view).toMatchObject({ stage: "baby", children: 2, notes: ["Бебешкото меню е ориентировъчно."] });
    expect(view!.days[0]!.meals[0]).toMatchObject({ kind: "lunch", title: "Пюре от морков и картоф (бебе)", minutes: 25 });
    expect(view!.days[0]!.meals[0]!.ingredients).toEqual([{ name: "Моркови", amount: "120 г", approximate: false }]);
  });

  it("ignores malformed or unknown groups instead of rendering them", () => {
    expect(projectLittleOnes({ recipes: [], days: [] })).toEqual([]);
    expect(projectLittleOnes({ little_ones: "x" })).toEqual([]);
    expect(projectLittleOnes({ little_ones: [{ ...menu, stage: "adult" }, { ...menu, children: 0 }, { ...menu, days: "x" }, null] })).toEqual([]);
  });

  it("lists each planner note once and drops non-text", () => {
    expect(planNotes({ notes: ["Цел: отслабване", "Цел: отслабване", "", 4, null, "Промоции: тиква"] })).toEqual(["Цел: отслабване", "Промоции: тиква"]);
    expect(planNotes({})).toEqual([]);
  });
});

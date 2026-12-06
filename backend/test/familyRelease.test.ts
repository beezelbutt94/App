import { expect, it, vi } from "vitest";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";
import { generatePlan } from "../src/planner/generate.js";
import type { Preferences } from "../src/domain/types.js";

vi.mock("../src/env.js", async importOriginal => ({
  ...await importOriginal<typeof import("../src/env.js")>(),
  env: () => ({PLANNER: "library"}),
}));

// Synthetic prices, real planner and checkout. Cases audit-1 through audit-20
// were measured on main before the PWA fixes on 6 December 2026.
type Case = [Preferences["diet"], number, boolean, number?];
const cases: Case[] = [
  ...Array.from({length:10}, (): Case => ["omnivore",7,false,2]),
  ["omnivore",3,false], ["vegetarian",3,false], ["vegan",3,false], ["vegan",3,true],
  ["vegetarian",7,false], ["vegan",7,false], ["vegan",7,true], ["vegetarian",7,true],
  ["vegetarian",3,true], ["omnivore",7,false],
];
cases.forEach(([diet, days, ban, children = 0], i) => {
  const menuId = "audit-" + (i+1);
  it(menuId + " fills all " + diet + " slots within budget and preferences", async () => {
    const profile = prefs({locale:"bg", adults:2, children, childrenAges:children?[5,9]:[],
      days, budgetEur:300, mealsPerDay:3, allowTofu:false, diet, excludedIngredients:ban?["тофу"]:[]});
    const {plan,grocery} = await generatePlan({prefs:profile, startDate:"2026-12-06", stores:[],
      ingredients:catalog(), offers:{byIngredient:catalogOffers(),staleChains:[]}}, new Map(), {menuId});
    const recipes = plan.days.flatMap(d=>d.meals.map(m=>plan.recipes.find(r=>r.id===m.recipeId)));
    expect(recipes.length).toBe(days * 3);
    expect(recipes.every(r=>r?.cuisine==="bulgarian")).toBe(true);
    expect(new Set(recipes.map(r=>r?.name)).size).toBe(days * 3);
    expect(grocery.lines.some(l=>l.ingredientId==="tofu")).toBe(false);
    expect(grocery.total).toBeLessThanOrEqual(300);
    expect(grocery.late).toEqual([]);
    expect(grocery.missing).toEqual([]);
  }, 30000);
});

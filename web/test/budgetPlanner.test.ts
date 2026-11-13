import { describe, expect, it } from "vitest";
import { optimizeWeeklyMenu, type Candidate, type HouseholdState } from "../lib/budgetPlanner";
const c=(id:string,slot:Candidate["slot"],tier:Candidate["tier"],costCents:number,quality=80):Candidate=>({
 id,title:id,slot,ingredientIds:[id],allergens:[],costCents,kcal:500,proteinG:32,
 vegetablesG:220,quality,tier,aisle:"fresh",priceVerified:true
});
const base:HouseholdState={household_size:4,weekly_budget:300,macros_target:null,
 dietary_exclusions:[],days:7,meals:["dinner"]};
const catalog=[c("lentils","dinner","value",350),c("chicken","dinner","standard",750),
 c("salmon","dinner","premium",1200),c("filler","dinner","value",50,10)];
describe("web budget planner",()=>{
 it("300 EUR for a family selects quality premium and never survival filler",()=>{
  const p=optimizeWeeklyMenu(base,catalog);
  expect(p.tier).toBe("premium");
  // Premium leads, but the planner prefers variation over the same dish seven dinners running.
  const ids=p.selections.map(s=>s.recipe.id);
  expect(ids.filter(id=>id==="salmon").length).toBeGreaterThan(ids.length/2);
  expect(ids.every(id=>id==="salmon"||id==="chicken")).toBe(true);
  expect(p.totalCents).toBeLessThanOrEqual(30000);
 });
 it("50 EUR selects affordable nutritious meals, not filler",()=>{
  const p=optimizeWeeklyMenu({...base,weekly_budget:50},catalog);
  expect(p.tier).toBe("value");
  const ids=p.selections.map(s=>s.recipe.id);
  expect(ids.filter(id=>id==="lentils").length).toBeGreaterThan(ids.length/2);
  expect(ids).not.toContain("filler");
  expect(ids).not.toContain("salmon");
  expect(p.totalCents).toBeLessThanOrEqual(5000);
 });
 it("never overrides allergy/ingredient exclusions for premium",()=>{
  const p=optimizeWeeklyMenu({...base,dietary_exclusions:["salmon"]},catalog);
  expect(p.selections.every(s=>s.recipe.id!=="salmon")).toBe(true);
 });
 it("rejects unverified prices, even if candidate is cheap",()=>{
  const p=optimizeWeeklyMenu(base,[{...c("fake","dinner","premium",100),priceVerified:false},...catalog]);
  expect(p.selections.some(s=>s.recipe.id==="fake")).toBe(false);
 });
 it("fails explicitly when safe healthy recipes cannot fit budget",()=>{
  expect(()=>optimizeWeeklyMenu({...base,weekly_budget:5},catalog)).toThrow(/infeasible/);
 });
 it("is deterministic for identical inputs",()=>{
  expect(optimizeWeeklyMenu(base,catalog)).toEqual(optimizeWeeklyMenu(base,catalog));
 });
});
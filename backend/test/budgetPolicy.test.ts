import {describe,it,expect} from "vitest";
import {premiumPreferenceBonus,shouldMinimizeBasketCost} from "../src/library/budgetPolicy.js";
const p={budgetEur:300,adults:2,children:2,days:7,mealsPerDay:3};
describe("premium family basket policy",()=>{
 it("rewards varied higher-tier mains when family weekly budget is 300 EUR",()=>{
  expect(premiumPreferenceBonus(p,"dinner","fish",14)).toBeGreaterThan(
   premiumPreferenceBonus(p,"dinner","legumes",14));
 });
 it("does not encourage costly fish at 50 EUR",()=>{
  expect(premiumPreferenceBonus({...p,budgetEur:50},"dinner","fish",14)).toBe(0);
 });
 it("does not trade breakfast for premium proteins",()=>{
  expect(premiumPreferenceBonus(p,"breakfast","fish",14)).toBe(0);
 });
 it("protects premium headroom from a late aggressive cheapest-basket pass",()=>{
  expect(shouldMinimizeBasketCost(p,165)).toBe(false);
  expect(shouldMinimizeBasketCost({...p,budgetEur:50},45)).toBe(true);
 });
});

import {describe,it,expect} from "vitest";
import {formatPurchaseQuantity, grocerySectionLabel, groupByShoppingSection} from "../lib/groceryPresentation";
import {canShowFirstFreePlan,isGenerating} from "../lib/menuUi";
describe("phone-first shopping presentation",()=>{
 it("shows small mass in grams without changing source value",()=>{
  expect(formatPurchaseQuantity(0.011,"kg")).toBe("11 г");
  expect(formatPurchaseQuantity(0.885,"kg")).toBe("885 г");
  expect(formatPurchaseQuantity(2.025,"kg")).toBe("2,025 кг");
 });
 it("formats liquids and eggs as human units",()=>{
  expect(formatPurchaseQuantity(0.075,"l")).toBe("75 мл");
  expect(formatPurchaseQuantity(1.155,"l")).toBe("1,155 л");
  expect(formatPurchaseQuantity(6,"pc")).toBe("6 бр.");
 });
 it("maps backend categories without claiming physical aisle numbers",()=>{
  expect(grocerySectionLabel("dairy")).toBe("Млечни продукти");
  expect(grocerySectionLabel("mystery")).toBe("Други продукти");
 });
 it("groups deterministically and preserves every item once",()=>{
  const lines=[{id:"a",category:"dairy"},{id:"b",category:"vegetables"},{id:"c",category:"dairy"}];
  const result=groupByShoppingSection(lines);
  expect(result.flatMap(x=>x.items.map(y=>y.id))).toEqual(["a","c","b"]);
  expect(lines.map(x=>x.id)).toEqual(["a","b","c"]);
 });
});
describe("first free menu CTA",()=>{
 it("does not offer first free plan when a prior ready menu is visible",()=>{
  expect(canShowFirstFreePlan(0,[{status:"ready"}])).toBe(false);
  expect(canShowFirstFreePlan(0,[{status:"generating"}])).toBe(false);
  expect(canShowFirstFreePlan(0,[])).toBe(true);
 });
 it("offers it again when the only menu was left 'generating' by a run that never finished",()=>{
  const now=Date.parse("2026-12-06T12:00:00Z");
  expect(canShowFirstFreePlan(0,[{status:"generating",created_at:"2026-12-06T11:55:00Z"}],now)).toBe(false);
  expect(canShowFirstFreePlan(0,[{status:"generating",created_at:"2026-12-06T11:49:00Z"}],now)).toBe(true);
  expect(isGenerating({status:"generating",created_at:"2026-12-06T11:49:00Z"},now)).toBe(false);
  expect(isGenerating({status:"ready",created_at:"2026-12-06T11:59:00Z"},now)).toBe(false);
 });
 it("does not show it with missing entitlement data",()=>{
  expect(canShowFirstFreePlan(null,[])).toBe(false);
  expect(canShowFirstFreePlan(1,[])).toBe(false);
 });
});

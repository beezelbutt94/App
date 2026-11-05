import { describe, expect, it } from "vitest";
import { regionalReferencePrices, withEstimates, type RegionalReferenceRow } from "../src/planner/data.js";
import { ingredients, offer } from "./fixtures.js";

const city = "Варна";
const row = (change: Partial<RegionalReferenceRow> = {}): RegionalReferenceRow => ({
  ingredient_id: "potatoes", city_name: city, price_eur_per_unit: 1.42,
  source_unit: "kg", observed_on: "2026-11-04", sample_count: 12, verified: true, ...change,
});

describe("regional reference fallback", () => {
  it("never treats foodprice.bg historical 2025 data as current 2026 prices", () => {
    expect(regionalReferencePrices([row({ observed_on: "2025-11-01" })], city, ingredients(), "2026-11-05").size).toBe(0);
  });

  it("requires exact city, unit, verification, fresh date, and valid price", () => {
    const invalid = [
      row({ city_name: "София" }), row({ verified: false }), row({ source_unit: "pc" }),
      row({ observed_on: "2026-10-20" }), row({ observed_on: "2026-11-06" }),
      row({ price_eur_per_unit: -3 }), row({ sample_count: 0 }),
    ];
    expect(regionalReferencePrices(invalid, city, ingredients(), "2026-11-05").size).toBe(0);
    expect(regionalReferencePrices([row()], city, ingredients(), "2026-11-05").get("potatoes")).toBe(1.42);
  });

  it("uses the freshest qualifying observation and never invents a store price", () => {
    const prices = regionalReferencePrices(
      [row({observed_on:"2026-11-03",price_eur_per_unit:1.1}),row()], city, ingredients(), "2026-11-05",
    );
    const set = withEstimates({byIngredient:new Map(),staleChains:[],regionalPrices:prices,nationalPrices:new Map([["potatoes",2]])}, ingredients(), [
      { id:"store-1", chain:"kaufland",name:"Kaufland Варна",city },
    ]);
    expect(set.byIngredient.get("potatoes")?.[0]?.price).toBe(1.42);
    expect(set.byIngredient.get("potatoes")?.[0]?.source).toBe("baseline");
    expect(set.regionalEstimatedIngredients).toContain("potatoes");
  });

  it("never overrides an actual store quote", () => {
    const prices = new Map([["potatoes", 0.8]]);
    const real = offer({ingredientId:"potatoes",price:1.25,packSize:1});
    const set = withEstimates({byIngredient:new Map([["potatoes",[real]]]),staleChains:[],regionalPrices:prices},ingredients(),[
      {id:"store-1",chain:"lidl",name:"Lidl Варна",city},
    ]);
    expect(set.byIngredient.get("potatoes")).toEqual([real]);
    expect(set.regionalEstimatedIngredients).not.toContain("potatoes");
  });
});

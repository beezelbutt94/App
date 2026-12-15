import { describe, expect, it } from "vitest";
import { mappingProblem, sizesInName, withoutAllergenProducts } from "../src/domain/productChecks.js";
import type { Ingredient, Offer } from "../src/domain/types.js";

const ing = (id: string, nameBg: string, nameEn: string, baseUnit: Ingredient["baseUnit"], allergens: string[]): Ingredient => ({
  id, nameBg, nameEn, baseUnit, allergens, category: "x", perishability: "medium" as Ingredient["perishability"], shelfLifeDays: 5,
  isAnimal: false, isMeat: false, isFish: false, isPork: false, kcalPerUnit: null, proteinPerUnit: null, carbsPerUnit: null, fatPerUnit: null,
});
const bread = ing("bread_wholegrain", "Пълнозърнест хляб", "Wholegrain bread", "kg", ["gluten"]);
const coconutMilk = ing("coconut_milk", "Кокосово мляко", "Coconut milk", "l", []);
const eggs = ing("eggs", "Яйца", "Eggs", "pc", ["eggs"]);
const passata = ing("tomato_passata", "Доматено пюре", "Tomato passata", "kg", []);
const yeast = ing("fresh_yeast", "Прясна мая", "Fresh yeast", "kg", []);
const chicken = ing("chicken_breast", "Пилешко филе", "Chicken breast", "kg", []);

describe("sizes written in a product name", () => {
  it("reads grams, kilograms, litres, pieces and multipacks in base units", () => {
    expect(sizesInName("Ориз 1 кг")).toEqual([{ quantity: 1, unit: "kg" }]);
    expect(sizesInName("Хляб 500г")).toEqual([{ quantity: 0.5, unit: "kg" }]);
    expect(sizesInName("Мляко 1,5 л")).toEqual([{ quantity: 1.5, unit: "l" }]);
    expect(sizesInName("Яйца М 10 бр")).toEqual([{ quantity: 10, unit: "pc" }]);
    expect(sizesInName("Кисело мляко 4x400г").map((s) => Math.round(s.quantity * 1000))).toEqual([1600, 400]);
  });
});

describe("an AI mapping of a product to an ingredient", () => {
  it("is refused when the name names an allergen the ingredient does not carry", () => {
    expect(mappingProblem("Пълнозърнест хляб с орехи 500г", 0.5, bread)).toMatch(/nuts/);
    expect(mappingProblem("Хляб със сусам 400г", 0.4, bread)).toMatch(/sesame/);
  });

  it("is refused for the same names in retailer spelling: mixed alphabets and other word forms", () => {
    expect(mappingProblem("Пълнозърнест хляб с opexи 500г", 0.5, bread)).toMatch(/nuts/);
    expect(mappingProblem("Пълнозърнест хляб със cуcaм 500г", 0.5, bread)).toMatch(/sesame/);
    expect(mappingProblem("Пилешко филе пaнирaно 500г", 0.5, chicken)).toMatch(/gluten/);
    expect(mappingProblem("Пилешко филе в сметанов сос 500г", 0.5, chicken)).toMatch(/milk/);
    expect(mappingProblem("Пилешко филе в горчичен сос 500г", 0.5, chicken)).toMatch(/mustard/);
  });

  it("is accepted for a catalogue name that only sounds like an allergen", () => {
    expect(mappingProblem("Доматена паста 200г", 0.2, passata)).toBeNull();
    expect(mappingProblem("Мая за хляб 42г", 0.042, yeast)).toBeNull();
  });

  it("is accepted when every allergen named is the ingredient's own", () => {
    expect(mappingProblem("Пълнозърнест хляб 500г", 0.5, bread)).toBeNull();
    expect(mappingProblem("Кокосово мляко 400 мл", 0.4, coconutMilk)).toBeNull();
  });

  it("is refused when the pack size contradicts the name or is implausible", () => {
    expect(mappingProblem("Пълнозърнест хляб 500г", 5, bread)).toMatch(/disagrees/);
    expect(mappingProblem("Пълнозърнест хляб", 400, bread)).toMatch(/implausible/);
    expect(mappingProblem("Яйца 10 бр", 0.5, eggs)).toMatch(/implausible/);
    expect(mappingProblem("Яйца М 10 бр", 10, eggs)).toBeNull();
  });
});

describe("offers for a household with allergies", () => {
  const offer = (productId: string | null, name: string): Offer => ({
    ingredientId: "bread_wholegrain", productId, storeId: null, chain: "lidl", name, packSize: 0.5, price: 2, promoPrice: null,
    lowQuality: false, qualityScore: null, source: productId ? "scraper" : "baseline", validTo: null,
  } as Offer);
  const set = { byIngredient: new Map([["bread_wholegrain", [offer("p1", "Хляб с орехи 500г"), offer("p2", "Пълнозърнест хляб 500г")]]]) };
  const ingredients = new Map([[bread.id, bread]]);

  it("drops real products whose names name one of the household's allergens", () => {
    const kept = withoutAllergenProducts(set, ingredients, ["nuts"]).byIngredient.get("bread_wholegrain")!;
    expect(kept.map((o) => o.productId)).toEqual(["p2"]);
  });

  it("drops them in retailer spelling too, and keeps a catalogue name that only sounds like the allergen", () => {
    const mixed = { byIngredient: new Map([["bread_wholegrain", [offer("p1", "Хляб с opexи 500г"), offer("p2", "Пълнозърнест хляб 500г")]]]) };
    expect(withoutAllergenProducts(mixed, ingredients, ["nuts"]).byIngredient.get("bread_wholegrain")!.map((o) => o.productId)).toEqual(["p2"]);
    const paste = { byIngredient: new Map([["tomato_passata", [offer("p3", "Доматена паста 200г")]]]) };
    expect(withoutAllergenProducts(paste, new Map([[passata.id, passata]]), ["gluten"]).byIngredient.get("tomato_passata")).toHaveLength(1);
  });

  it("keeps everything for a household without allergies, and estimates whose name is an ingredient id", () => {
    expect(withoutAllergenProducts(set, ingredients, []).byIngredient.get("bread_wholegrain")).toHaveLength(2);
    const estimate = { byIngredient: new Map([["bread_wholegrain", [offer(null, "bread_wholegrain with nuts")]]]) };
    expect(withoutAllergenProducts(estimate, ingredients, ["nuts"]).byIngredient.get("bread_wholegrain")).toHaveLength(1);
  });

  it("leaves an ingredient with no product offer so the estimate step can price it", () => {
    const only = { byIngredient: new Map([["bread_wholegrain", [offer("p1", "Хляб с орехи 500г")]]]) };
    expect(withoutAllergenProducts(only, ingredients, ["nuts"]).byIngredient.has("bread_wholegrain")).toBe(false);
  });
});

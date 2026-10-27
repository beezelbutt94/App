import type { Ingredient, Offer, Preferences } from "../src/domain/types.js";

const base = { isAnimal: false, isMeat: false, isFish: false, isPork: false, proteinPerUnit: null, carbsPerUnit: null, fatPerUnit: null };

export const ING: Record<string, Ingredient> = {
  chicken_breast: { ...base, id: "chicken_breast", nameEn: "Chicken breast fillet", nameBg: "Пилешко филе", category: "meat",
    baseUnit: "kg", perishability: "high", shelfLifeDays: 2, allergens: [], isAnimal: true, isMeat: true, kcalPerUnit: 1200 },
  pork_mince: { ...base, id: "pork_mince", nameEn: "Pork mince", nameBg: "Свинска кайма", category: "meat", baseUnit: "kg",
    perishability: "high", shelfLifeDays: 1, allergens: [], isAnimal: true, isMeat: true, isPork: true, kcalPerUnit: 2630 },
  white_cheese: { ...base, id: "white_cheese", nameEn: "White brine cheese", nameBg: "Бяло саламурено сирене", category: "dairy",
    baseUnit: "kg", perishability: "medium", shelfLifeDays: 14, allergens: ["milk"], isAnimal: true, kcalPerUnit: 2640 },
  flour: { ...base, id: "flour", nameEn: "Wheat flour", nameBg: "Брашно", category: "grains", baseUnit: "kg",
    perishability: "stable", shelfLifeDays: 240, allergens: ["gluten"], kcalPerUnit: 3640 },
  potatoes: { ...base, id: "potatoes", nameEn: "Potatoes", nameBg: "Картофи", category: "produce", baseUnit: "kg",
    perishability: "stable", shelfLifeDays: 30, allergens: [], kcalPerUnit: 770 },
  rice: { ...base, id: "rice", nameEn: "Rice", nameBg: "Ориз", category: "grains", baseUnit: "kg",
    perishability: "stable", shelfLifeDays: 540, allergens: [], kcalPerUnit: 3600 },
  eggs: { ...base, id: "eggs", nameEn: "Eggs", nameBg: "Яйца", category: "eggs", baseUnit: "pc",
    perishability: "stable", shelfLifeDays: 21, allergens: ["eggs"], isAnimal: true, kcalPerUnit: 72 },
  honey: { ...base, id: "honey", nameEn: "Honey", nameBg: "Мед", category: "pantry", baseUnit: "kg",
    perishability: "stable", shelfLifeDays: 720, allergens: [], kcalPerUnit: 3040 },
};

export const ingredients = () => new Map(Object.values(ING).map((i) => [i.id, i]));

export const offer = (o: Partial<Offer> & Pick<Offer, "ingredientId" | "packSize" | "price">): Offer => ({
  productId: `p-${o.ingredientId}-${o.packSize}-${o.price}`,
  storeId: "store-1",
  chain: "lidl",
  name: o.ingredientId,
  promoPrice: null,
  lowQuality: false,
  qualityScore: 100,
  source: "kzp_open_data",
  validTo: null,
  ...o,
});

export const prefs = (p: Partial<Preferences> = {}): Preferences => ({
  diet: "omnivore", budgetEur: 60, days: 7, calorieTargetPerAdult: null, adults: 2, children: 0, childrenAges: [],
  allergies: [], excludedIngredients: [], mealsPerDay: 3, avoidLowQuality: true, allowFromScratch: true,
  storeIds: ["store-1"], locale: "bg", ...p,
});

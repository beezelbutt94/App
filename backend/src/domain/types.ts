export type BaseUnit = "kg" | "l" | "pc";
export type RecipeUnit = "g" | "ml" | "pc";
export type Perishability = "high" | "medium" | "stable";
export type PriceSource = "kzp_open_data" | "scraper" | "baseline";
export type Diet =
  | "omnivore"
  | "vegetarian"
  | "vegan"
  | "pescatarian"
  | "keto"
  | "low_carb"
  | "halal"
  | "gluten_free"
  | "high_protein";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
import type { MenuStyle, PortionChoice } from "./menuPersonalization.js";

export type Locale = "bg" | "en";
export type Difficulty = "novice" | "moderate" | "test_of_skill" | "master_chef";
export type Cuisine = "bulgarian" | "mediterranean" | "asian" | "mexican" | "international";

export interface Ingredient {
  id: string;
  nameEn: string;
  nameBg: string;
  category: string;
  baseUnit: BaseUnit;
  perishability: Perishability;
  shelfLifeDays: number;
  allergens: string[];
  isAnimal: boolean;
  isMeat: boolean;
  isFish: boolean;
  isPork: boolean;
  kcalPerUnit: number | null;
  proteinPerUnit: number | null;
  carbsPerUnit: number | null;
  fatPerUnit: number | null;
}

/** One purchasable pack of an ingredient in one store (or chain-wide). Prices in EUR. */
export interface Offer {
  ingredientId: string;
  productId: string | null;
  storeId: string | null;
  chain: string;
  name: string;
  packSize: number; // in the ingredient's base unit
  price: number; // regular shelf price per pack
  promoPrice: number | null; // promotional price per pack
  loyaltyPrice?: number | null; // per pack with the chain's loyalty card (Kaufland Card); never used in totals
  lowQuality: boolean;
  qualityScore: number | null;
  source: PriceSource;
  validTo: string | null;
  /** Priced per kg/l and weighed for the customer (counter, bulk, produce, "~10КГ" variable weight): any amount can be bought. */
  soldByWeight?: boolean;
}

export interface Preferences {
  diet: Diet;
  budgetEur: number;
  days: number;
  calorieTargetPerAdult: number | null;
  adults: number;
  children: number;
  childrenAges: number[];
  allergies: string[];
  excludedIngredients: string[];
  mealsPerDay: number;
  avoidLowQuality: boolean;
  allowFromScratch: boolean;
  storeIds: string[];
  locale: Locale;
  /** Ingredient ids the household keeps at home (oil, salt, spices...): used for free, not bought. */
  pantry?: string[];
  /** Members who eat differently from `diet` (e.g. 1 vegan among meat eaters); they are part of adults/children. */
  dietGroups?: DietGroup[];
  /** Soft cooking preference, never a dietary exemption. */
  menuStyle?: MenuStyle;
  /** Slightly more food, subject to all existing nutrition, cart and budget checks. */
  portionChoice?: PortionChoice;
}

export interface DietGroup {
  diet: Diet;
  adults: number;
  children: number;
  childrenAges?: number[];
}

/**
 * Modular meals for mixed-diet households: the recipe itself is the shared base every diet can eat; an add-on
 * is extra food for one diet group only (e.g. grilled sausage for the meat eaters), sized for that group.
 */
export interface AddOn {
  diet: Diet;
  portions: number; // adult-portion equivalents of the group, set by code
  ingredients: RecipeIngredient[];
  note: string;
}

export interface RecipeIngredient {
  ingredientId: string;
  quantityPerPortion: number;
  unit: RecipeUnit;
}

export interface Recipe {
  id: string;
  name: string;
  mealType: MealType;
  ingredients: RecipeIngredient[];
  steps: string[];
  prepMinutes: number;
  kcalPerPortion: number;
  difficulty: Difficulty;
  cuisine: Cuisine;
  addOns?: AddOn[];
}

export interface PlanDay {
  day: number; // 0-based offset from the start date
  meals: { mealType: MealType; recipeId: string }[];
}

export interface PlanDraft {
  recipes: Recipe[];
  days: PlanDay[];
  notes: string[];
}

export const effectivePrice = (o: Offer): number => o.promoPrice ?? o.price;

/** Card-holder price per pack for the shopping-list badge, only when it beats what everyone pays. */
export const loyaltyPrice = (o: Offer): number | null =>
  o.loyaltyPrice != null && o.loyaltyPrice > 0 && o.loyaltyPrice < effectivePrice(o) ? o.loyaltyPrice : null;

/**
 * The grocery_items column for [loyaltyPrice], left out when there is none: a bulk insert only names the
 * columns its rows carry, so this keeps working on a database without the column.
 */
/**
 * grocery_items weight flag must be explicit on every row: in mixed bulk inserts PostgREST turns an omitted
 * field into NULL, which violates the NOT NULL column. The name drops the "~10КГ" / "около 2 кг" size and
 * carries the weight to buy, so even an app
 * that only prints "packs × name" shows "1 × КАРТОФИ 50/70 · 6,6 кг" rather than a sack count.
 */
export const weighedColumns = (o: Offer, displayName: string, locale: "bg" | "en" = "bg"): { display_name: string; sold_by_weight: boolean } => {
  // A baseline line is an estimate (stale chain data, or no price in the chosen stores): say so on the line.
  const approx = o.source === "baseline" ? (locale === "bg" ? " (ориентировъчна цена)" : " (approximate price)") : "";
  if (!o.soldByWeight) return { display_name: `${displayName}${approx}`, sold_by_weight: false };
  const name = displayName.replace(/(?:около|ок\.|~|прибл\.?)\s*\d+(?:[.,]\d+)?\s*(?:кг|kg|л|l)\.?/giu, " ")
    .replace(/\s{2,}/g, " ").trim();
  return { display_name: `${name} · ${formatWeight(o.packSize)}${approx}`, sold_by_weight: true };
};

/** 6.55 -> "6,55 кг", 0.4 -> "400 г" (the base unit is kg; litres read the same way for liquids). */
export const formatWeight = (kg: number): string =>
  kg < 1 ? `${Math.round(kg * 1000)} г` : `${(Math.round(kg * 100) / 100).toString().replace(".", ",")} кг`;

export const loyaltyColumn = (o: Offer): { loyalty_unit_price_eur?: number } => {
  const price = loyaltyPrice(o);
  return price === null ? {} : { loyalty_unit_price_eur: price };
};

/**
 * Deterministic checks on a retail product before its AI-proposed mapping to an ingredient is stored. The model
 * reads names well, but whether a product is safe for an allergy and how much is in the pack are decided here.
 */
import { ALLERGEN_KEYWORDS, findAllergenWords } from "./safety.js";
import type { BaseUnit, Ingredient, Offer } from "./types.js";

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const END = String.raw`(?!\p{L})`;
const num = (s: string) => Number(s.replace(",", "."));

const SIZES: { re: RegExp; unit: BaseUnit; factor: number; multi?: boolean }[] = [
  { re: new RegExp(`${NUM}\\s*[xх*]\\s*${NUM}\\s*(?:гр|г|gr|g)${END}`, "giu"), unit: "kg", factor: 0.001, multi: true },
  { re: new RegExp(`${NUM}\\s*[xх*]\\s*${NUM}\\s*(?:мл|ml)${END}`, "giu"), unit: "l", factor: 0.001, multi: true },
  { re: new RegExp(`${NUM}\\s*[xх*]\\s*${NUM}\\s*(?:кг|kg)${END}`, "giu"), unit: "kg", factor: 1, multi: true },
  { re: new RegExp(`${NUM}\\s*[xх*]\\s*${NUM}\\s*(?:л|l)${END}`, "giu"), unit: "l", factor: 1, multi: true },
  { re: new RegExp(`${NUM}\\s*(?:кг|kg|килограма?)${END}`, "giu"), unit: "kg", factor: 1 },
  { re: new RegExp(`${NUM}\\s*(?:грама|гр|г|gr|g)${END}`, "giu"), unit: "kg", factor: 0.001 },
  { re: new RegExp(`${NUM}\\s*(?:литра|литър|л|l)${END}`, "giu"), unit: "l", factor: 1 },
  { re: new RegExp(`${NUM}\\s*(?:мл|ml)${END}`, "giu"), unit: "l", factor: 0.001 },
  { re: new RegExp(`${NUM}\\s*(?:броя|бройки|бр|pcs|pc)${END}`, "giu"), unit: "pc", factor: 1 },
];

/** Every pack size written in a product name, in base units ("2x200г" gives 0.4 kg and 0.2 kg). */
export function sizesInName(name: string): { quantity: number; unit: BaseUnit }[] {
  const out: { quantity: number; unit: BaseUnit }[] = [];
  for (const { re, unit, factor, multi } of SIZES) {
    for (const m of name.matchAll(re)) {
      if (multi) {
        out.push({ quantity: num(m[1]!) * num(m[2]!) * factor, unit }, { quantity: num(m[2]!) * factor, unit });
      } else {
        out.push({ quantity: num(m[1]!) * factor, unit });
      }
    }
  }
  const seen = new Set<string>();
  return out.filter((s) => {
    const key = `${s.unit}:${s.quantity.toFixed(6)}`;
    if (!Number.isFinite(s.quantity) || s.quantity <= 0 || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Allergens (out of `allergens`) a product's name names beyond what its ingredient's own name does: "Хляб с орехи" as
 * plain bread names nuts, while "Кокосово мляко" as coconut milk names nothing extra.
 */
export function allergensBeyondIngredient(productName: string, ingredient: Pick<Ingredient, "nameBg" | "nameEn">,
  allergens: string[]): string[] {
  const own = new Set(findAllergenWords(`${ingredient.nameBg} ${ingredient.nameEn}`, allergens).map((h) => h.allergen));
  return [...new Set(findAllergenWords(productName, allergens).map((h) => h.allergen))].filter((a) => !own.has(a));
}

/**
 * The offers without real products whose names name one of the household's allergens ("Пълнозърнест хляб с орехи"
 * filed as plain bread, for a nut allergy). Estimated prices carry no product and are kept; an ingredient left with no
 * offer gets an estimate like any other unpriced ingredient.
 */
export function withoutAllergenProducts<T extends { byIngredient: Map<string, Offer[]> }>(set: T,
  ingredients: Map<string, Ingredient>, allergies: string[]): T {
  if (!allergies.length) return set;
  const byIngredient = new Map<string, Offer[]>();
  for (const [id, offers] of set.byIngredient) {
    const ing = ingredients.get(id);
    const kept = ing ? offers.filter((o) => o.productId === null || !allergensBeyondIngredient(o.name, ing, allergies).length) : offers;
    if (kept.length) byIngredient.set(id, kept);
  }
  return { ...set, byIngredient };
}

/** Plausible content of one retail pack, per base unit. */
const PACK_BOUNDS: Record<BaseUnit, [number, number]> = { kg: [0.005, 25], l: [0.005, 25], pc: [1, 100] };

/**
 * Why an AI-proposed mapping of a product to an ingredient must not be stored, or null when it may. A product whose
 * name names an allergen the ingredient does not carry ("хляб с орехи" as plain bread) would reach households
 * avoiding that allergen; a pack size the name contradicts would misprice every menu that buys it.
 */
export function mappingProblem(productName: string, packSize: number, ingredient: Ingredient): string | null {
  const foreign = allergensBeyondIngredient(productName, ingredient, Object.keys(ALLERGEN_KEYWORDS))
    .filter((a) => !ingredient.allergens.includes(a));
  if (foreign.length) return `name mentions ${foreign.join(", ")}, which ${ingredient.id} does not carry`;
  const [min, max] = PACK_BOUNDS[ingredient.baseUnit];
  if (!Number.isFinite(packSize) || packSize < min || packSize > max) return `pack size ${packSize} ${ingredient.baseUnit} is implausible`;
  const written = sizesInName(productName).filter((s) => s.unit === ingredient.baseUnit);
  if (written.length && !written.some((s) => Math.abs(s.quantity - packSize) <= 0.1 * s.quantity + 1e-9)) {
    return `pack size ${packSize} ${ingredient.baseUnit} disagrees with the name (${written.map((s) => s.quantity).join(", ")})`;
  }
  return null;
}

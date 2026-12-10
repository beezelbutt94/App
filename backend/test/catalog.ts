/** The real ingredient catalog, read from the seed migration, so library tests run against production data. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { BaseUnit, Ingredient, Offer, Perishability } from "../src/domain/types.js";
import { withEstimates } from "../src/planner/data.js";

const SEED = fileURLToPath(new URL("../../supabase/migrations/20261027000300_seed_catalog.sql", import.meta.url));
/** Ingredients added after the seed, in the same row format. */
const LATER = [
  "20261113200000_deli_ingredients.sql",
  "20261202113000_bulgarian_baking_ingredients.sql",
  "20261203204000_bg_semolina_ingredients.sql",
].map((file) => fileURLToPath(new URL(`../../supabase/migrations/${file}`, import.meta.url)));

const ROW = new RegExp(
  String.raw`^\s*\('([a-z_]+)', '((?:[^']|'')*)', '((?:[^']|'')*)', '([a-z_]+)', '(kg|l|pc)', '(high|medium|stable)'::public\.perishability, ` +
  String.raw`(\d+), (?:'\{\}'::text\[\]|array\[([^\]]*)\]::text\[\]), (true|false), (true|false), (true|false), (true|false), ` +
  String.raw`([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)`,
);

export function catalog(): Map<string, Ingredient> {
  const out = new Map<string, Ingredient>();
  for (const line of [SEED, ...LATER].flatMap((file) => readFileSync(file, "utf8").split("\n"))) {
    const m = ROW.exec(line);
    if (!m) continue;
    const [, id, nameEn, nameBg, category, baseUnit, perishability, shelf, allergens, animal, meat, fish, pork, kcal, protein, carbs, fat] = m;
    out.set(id!, {
      id: id!, nameEn: nameEn!.replaceAll("''", "'"), nameBg: nameBg!.replaceAll("''", "'"), category: category!,
      baseUnit: baseUnit as BaseUnit, perishability: perishability as Perishability, shelfLifeDays: Number(shelf),
      allergens: allergens ? [...allergens.matchAll(/'([a-z_]+)'/g)].map((a) => a[1]!) : [],
      isAnimal: animal === "true", isMeat: meat === "true", isFish: fish === "true", isPork: pork === "true",
      kcalPerUnit: Number(kcal), proteinPerUnit: Number(protein), carbsPerUnit: Number(carbs), fatPerUnit: Number(fat),
    });
  }
  return out;
}

/** Rough Bulgarian shelf prices (EUR per base unit) and a typical pack size, for every catalog item. */
const PRICE: Record<string, [perUnit: number, pack: number]> = {
  chicken_whole: [4.6, 1.5], chicken_breast: [7.9, 0.5], chicken_legs: [4.9, 1], pork_mince: [6.9, 0.5], mixed_mince: [6.5, 0.5],
  beef_mince: [9.9, 0.5], pork_neck: [8.5, 0.6], pork_shoulder: [6.9, 1], beef_stew: [12.9, 0.5], turkey_breast: [10.9, 0.5],
  mackerel: [6.5, 0.5], hake: [8.9, 0.5], salmon: [24, 0.3], tuna_canned: [14, 0.16], milk: [1.5, 1], yogurt: [2.4, 0.4],
  white_cheese: [9.5, 0.4], kashkaval: [12.5, 0.4], butter: [10, 0.125], cream: [5, 0.2], cottage_cheese: [5.5, 0.25],
  eggs: [0.28, 10], flour: [1.1, 1], fresh_yeast: [5, 0.042], dry_yeast: [20, 0.01], baking_powder: [10, 0.01],
  bread_white: [2.2, 0.5], bread_wholegrain: [3.6, 0.4], rice: [2.5, 1], pasta: [2.4, 0.5], oats: [2.6, 0.5], bulgur: [3, 0.5],
  lentils: [3.4, 0.5], dry_beans: [3.8, 0.5], chickpeas: [3.6, 0.5], potatoes: [1.1, 2], onions: [1, 1], garlic: [6, 0.2],
  carrots: [1.2, 1], cabbage: [0.9, 1.5], tomatoes: [2.9, 1], cucumbers: [2.5, 1], peppers: [3.4, 1], zucchini: [2.6, 1],
  spinach: [5, 0.4], lettuce: [1.2, 1], leeks: [3, 0.5], mushrooms: [5.8, 0.4], pumpkin: [1.3, 2], apples: [2, 1], bananas: [2.3, 1],
  oranges: [2.4, 1], lemons: [3.5, 0.5], frozen_peas: [3.5, 0.45], frozen_mixed_veg: [3.6, 0.45], frozen_spinach: [3.4, 0.45],
  sunflower_oil: [2.6, 1], olive_oil: [11, 0.5], sugar: [1.4, 1], salt: [0.8, 1], tomato_passata: [2.6, 0.5],
  canned_tomatoes: [2.4, 0.4], honey: [12, 0.45], vinegar: [1.5, 0.7], paprika: [25, 0.05], black_pepper: [40, 0.02],
  walnuts: [16, 0.2], tofu: [12, 0.2],
  filo_pastry: [2.12 / 0.47, 0.47], cinnamon: [15, 0.08],
  // Test fixtures use the T Market Online shelf labels observed 3 Dec 2026.
  cornmeal: [1 / 0.45, 0.45], wheat_semolina: [0.89 / 0.5, 0.5],
  salami: [11, 0.3], ham: [10, 0.2], frankfurters: [8, 0.4], lukanka: [24, 0.25], kebapcheta: [9, 0.6], lutenitsa: [4.5, 0.55],
  olives: [9, 0.2], pickles: [4, 0.68], mayonnaise: [7, 0.3],
};

/** One offer per catalog ingredient at the prices above. */
export function catalogOffers(only?: (id: string) => boolean): Map<string, Offer[]> {
  const out = new Map<string, Offer[]>();
  for (const [id, [perUnit, pack]] of Object.entries(PRICE)) {
    if (only && !only(id)) continue;
    out.set(id, [{
      ingredientId: id, productId: `p-${id}`, storeId: "store-1", chain: "lidl", name: id, packSize: pack,
      price: Math.round(perUnit * pack * 100) / 100, promoPrice: null, lowQuality: false, qualityScore: 70, source: "kzp_open_data",
      validTo: null,
    }]);
  }
  return out;
}

/**
 * A chain's own prices for `ids`, every other ingredient at its national estimate: the offers production plans from
 * (planner/data.ts withEstimates).
 */
export function estimatedOffers(ids: string[]): Map<string, Offer[]> {
  const national = new Map([...catalogOffers()].map(([id, [o]]) => [id, o!.price / o!.packSize]));
  return withEstimates({ byIngredient: catalogOffers((id) => ids.includes(id)), staleChains: [], nationalPrices: national },
    catalog(), [{ id: "store-1", chain: "lidl", name: "Store", city: null }]).byIngredient;
}

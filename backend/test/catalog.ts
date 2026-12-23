/** The real ingredient catalog, read from the seed migration, so library tests run against production data. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { BaseUnit, Ingredient, Perishability, Preferences } from "../src/domain/types.js";
import type { LibraryInputs } from "../src/library/planner.js";
import { allowedIngredients } from "../src/planner/generate.js";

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

/** What the library planner is given for one household: the catalogue and the ingredients the household may use. */
export function libraryInputs(prefs: Preferences, startDate: string, ingredients: Map<string, Ingredient>): LibraryInputs {
  return { prefs, startDate, ingredients, allowedIds: new Set(allowedIngredients({ prefs, ingredients }).map((i) => i.id)) };
}

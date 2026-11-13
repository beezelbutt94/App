import type { SupabaseClient } from "@supabase/supabase-js";
import type { CatalogItem } from "./recipeParse";

/** The catalogue the ingredient parser maps to: names and aliases, readable by any signed-in user. */
export async function loadCatalog(db: SupabaseClient): Promise<CatalogItem[] | null> {
  const [ingredients, aliases] = await Promise.all([
    db.from("ingredients").select("id,name_bg,name_en,base_unit"),
    db.from("ingredient_aliases").select("ingredient_id,alias").limit(5000),
  ]);
  if (ingredients.error || aliases.error) return null;
  const byId = new Map<string, string[]>();
  for (const a of aliases.data ?? []) byId.set(a.ingredient_id, [...(byId.get(a.ingredient_id) ?? []), String(a.alias)]);
  return (ingredients.data ?? []).map((i) => ({ id: i.id, name_bg: i.name_bg, name_en: i.name_en, base_unit: i.base_unit, aliases: byId.get(i.id) ?? [] }));
}

/** PostgREST/Postgres "column does not exist": the database has not had the newest migration yet. */
export const missingColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === "PGRST204" || error.code === "42703" || /column .* does not exist|Could not find the .* column/i.test(error.message ?? ""));

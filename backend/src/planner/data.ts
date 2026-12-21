import { z } from "zod";
import { db, must } from "../supabase.js";
import type { Ingredient, Preferences } from "../domain/types.js";
import { swapLessons, type PastSwap } from "../domain/swapLessons.js";

export async function loadIngredients(): Promise<Map<string, Ingredient>> {
  const rows = must(await db().from("ingredients").select("*,ingredient_aliases(alias)"), "load ingredients") as Record<string, unknown>[];
  return new Map(
    rows.map((r) => [
      r.id as string,
      {
        id: r.id as string,
        nameEn: r.name_en as string,
        nameBg: r.name_bg as string,
        aliases: (r.ingredient_aliases as { alias: string }[]).map((row) => row.alias),
        category: r.category as string,
        baseUnit: r.base_unit as Ingredient["baseUnit"],
        perishability: r.perishability as Ingredient["perishability"],
        shelfLifeDays: r.shelf_life_days as number,
        allergens: (r.allergens as string[]) ?? [],
        isAnimal: Boolean(r.is_animal),
        isMeat: Boolean(r.is_meat),
        isFish: Boolean(r.is_fish),
        isPork: Boolean(r.is_pork),
        kcalPerUnit: r.kcal_per_base_unit === null ? null : Number(r.kcal_per_base_unit),
        proteinPerUnit: r.protein_g_per_base_unit === null ? null : Number(r.protein_g_per_base_unit),
        carbsPerUnit: r.carbs_g_per_base_unit === null ? null : Number(r.carbs_g_per_base_unit),
        fatPerUnit: r.fat_g_per_base_unit === null ? null : Number(r.fat_g_per_base_unit),
      },
    ]),
  );
}

const DietGroupsSchema = z.array(z.object({
  diet: z.enum(["omnivore", "vegetarian", "vegan", "pescatarian", "keto", "low_carb", "halal", "gluten_free", "high_protein"]),
  adults: z.number().int().min(0).max(12),
  children: z.number().int().min(0).max(12),
  childrenAges: z.array(z.number().int().min(0).max(17)).max(12).optional(),
})).max(6);

/** preferences.diet_groups is written by the app; anything malformed counts as "everyone eats the main diet". */
export function parseDietGroups(raw: unknown): NonNullable<Preferences["dietGroups"]> {
  const parsed = DietGroupsSchema.safeParse(raw ?? []);
  return parsed.success ? parsed.data : [];
}

export async function loadPreferences(userId: string): Promise<Preferences | null> {
  const [prefRes, profileRes] = await Promise.all([
    db().from("preferences").select("*").eq("user_id", userId).maybeSingle(),
    db().from("profiles").select("locale").eq("id", userId).maybeSingle(),
  ]);
  const p = must(prefRes, "load preferences") as Record<string, unknown> | null;
  if (!p) return null;
  const profile = must(profileRes, "load profile") as { locale: "bg" | "en" } | null;
  return {
    diet: p.diet as Preferences["diet"],
    days: p.timeframe_days as number,
    calorieTargetPerAdult: (p.calorie_target_per_adult as number | null) ?? null,
    adults: p.household_adults as number,
    children: p.household_children as number,
    childrenAges: (p.children_ages as number[]) ?? [],
    allergies: (p.allergies as string[]) ?? [],
    excludedIngredients: (p.excluded_ingredients as string[]) ?? [],
    preferredIngredients: Array.isArray(p.preferred_ingredients) ? p.preferred_ingredients.filter((id): id is string => typeof id === "string" && /^[a-z0-9_]{1,80}$/.test(id)) : [],
    mealsPerDay: p.meals_per_day as number,
    allowFromScratch: Boolean(p.allow_from_scratch),
    locale: profile?.locale ?? "bg",
    dietGroups: parseDietGroups(p.diet_groups),
    ...personalisation(p),
  };
}

// A household that once chose the retired "save_money" goal reads as balanced.
const GOALS = ["balanced", "lose_weight", "gain_weight"] as const;
const STYLES = ["balanced", "low_sugar", "high_vitamin"] as const;

/**
 * The newer preference columns. A database that does not have them yet, or a malformed value, reads as the
 * defaults: a balanced menu, no tofu, no child exclusions, and unknown months (a baby then counts as under six
 * months, so nothing solid is planned for it by guesswork).
 */
export function personalisation(p: Record<string, unknown>): Pick<Preferences, "menuGoal" | "menuStyle" | "allowTofu" | "childrenMonths" | "childDislikes"> {
  const months = Array.isArray(p.children_months) ? p.children_months.map((m) => (typeof m === "number" && Number.isInteger(m) && m >= 0 && m <= 11 ? m : -1)) : [];
  return {
    menuGoal: GOALS.find((g) => g === p.menu_goal) ?? "balanced",
    menuStyle: STYLES.find((g) => g === p.menu_style) ?? "balanced",
    allowTofu: p.allow_tofu === true,
    childrenMonths: months,
    childDislikes: Array.isArray(p.child_dislikes) ? p.child_dislikes.filter((x): x is string => typeof x === "string" && /^[a-z0-9_]{1,80}$/.test(x)) : [],
  };
}

/** The household's swaps of the last 90 days, newest first, as lessons for the next menu. */
export async function loadSwapLessons(userId: string): Promise<string[]> {
  const rows = must(
    await db().from("menu_swaps").select("reason, old_recipe_name, old_difficulty").eq("user_id", userId)
      .gte("created_at", new Date(Date.now() - 90 * 24 * 3600_000).toISOString())
      .order("created_at", { ascending: false }).limit(50),
    "load swap history",
  ) as { reason: PastSwap["reason"]; old_recipe_name: string; old_difficulty: PastSwap["oldDifficulty"] }[];
  return swapLessons(rows.map((r) => ({ reason: r.reason, oldRecipeName: r.old_recipe_name, oldDifficulty: r.old_difficulty })));
}

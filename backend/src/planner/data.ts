import { z } from "zod";
import { db, must } from "../supabase.js";
import type { Ingredient, Offer, Preferences, PriceSource } from "../domain/types.js";
import { swapLessons, type PastSwap } from "../domain/swapLessons.js";

export async function loadIngredients(): Promise<Map<string, Ingredient>> {
  const rows = must(await db().from("ingredients").select("*"), "load ingredients") as Record<string, unknown>[];
  return new Map(
    rows.map((r) => [
      r.id as string,
      {
        id: r.id as string,
        nameEn: r.name_en as string,
        nameBg: r.name_bg as string,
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
    budgetEur: Number(p.budget_eur),
    days: p.timeframe_days as number,
    calorieTargetPerAdult: (p.calorie_target_per_adult as number | null) ?? null,
    adults: p.household_adults as number,
    children: p.household_children as number,
    childrenAges: (p.children_ages as number[]) ?? [],
    allergies: (p.allergies as string[]) ?? [],
    excludedIngredients: (p.excluded_ingredients as string[]) ?? [],
    mealsPerDay: p.meals_per_day as number,
    avoidLowQuality: Boolean(p.avoid_low_quality),
    allowFromScratch: Boolean(p.allow_from_scratch),
    storeIds: (p.preferred_store_ids as string[]) ?? [],
    locale: profile?.locale ?? "bg",
    pantry: (p.pantry as string[] | undefined) ?? [],
    dietGroups: parseDietGroups(p.diet_groups),
  };
}

export interface StoreInfo {
  id: string;
  chain: string;
  name: string;
  city: string | null;
}

export async function loadStores(ids: string[]): Promise<StoreInfo[]> {
  if (!ids.length) return [];
  const rows = must(await db().from("stores").select("id, chain_code, name, city").in("id", ids), "load stores") as {
    id: string; chain_code: string; name: string; city: string | null;
  }[];
  return rows.map((r) => ({ id: r.id, chain: r.chain_code, name: r.name, city: r.city }));
}

export interface OfferSet {
  byIngredient: Map<string, Offer[]>;
  staleChains: string[]; // chains whose data is missing or stale: their gaps are priced from the baseline
  storesWithoutPrices?: string[]; // chosen stores with no price at all (no offers and no baseline)
}

/**
 * Current offers for the chosen stores. A chain whose scraper has not succeeded in 48 h (layout
 * change, block, outage) is flagged "estimated prices", so the user knows to expect small
 * differences at the till; its offers that are still valid today are kept, and what they do not
 * cover is priced from `baseline_prices`.
 */
export async function loadOffers(stores: StoreInfo[], onDate: string): Promise<OfferSet> {
  const storeIds = stores.map((s) => s.id);
  const chains = [...new Set(stores.map((s) => s.chain))];
  const [offersRes, ...freshness] = await Promise.all([
    db().rpc("current_offers_v2", { p_store_ids: storeIds, p_on: onDate }),
    ...chains.map((c) => db().rpc("chain_data_fresh", { p_chain: c, p_max_age_hours: 48 })),
  ]);
  const rows = must(offersRes, "load offers") as OfferRow[];
  const staleChains = chains.filter((_, i) => freshness[i]?.data !== true);
  const baseline = staleChains.length
    ? must(
      await db().from("baseline_prices").select("ingredient_id, chain_code, avg_price_per_unit").in("chain_code", staleChains),
      "load baseline prices",
    ) as BaselineRow[]
    : [];
  return assembleOffers(stores, rows, staleChains, baseline);
}

export type OfferRow = Record<string, unknown>;
export interface BaselineRow { ingredient_id: string; chain_code: string; avg_price_per_unit: number }

/** The offer set from the database rows (pure, so the rules are testable). */
export function assembleOffers(stores: StoreInfo[], rows: OfferRow[], staleChains: string[], baseline: BaselineRow[]): OfferSet {
  const byIngredient = new Map<string, Offer[]>();
  const push = (o: Offer) => byIngredient.set(o.ingredientId, [...(byIngredient.get(o.ingredientId) ?? []), o]);
  const covered = new Set<string>(); // "chain:ingredient" with a real offer
  for (const r of rows) {
    // Reject invalid price and pack data before it can affect grocery totals or suppress a baseline.
    const packSize = Number(r.pack_size);
    const price = Number(r.price_eur);
    if (r.pack_size == null || !Number.isFinite(packSize) || packSize <= 0 || r.price_eur == null || !Number.isFinite(price) || price <= 0) continue;
    const promo = r.promo_price_eur == null ? null : Number(r.promo_price_eur);
    const loyalty = r.loyalty_price_eur == null ? null : Number(r.loyalty_price_eur);
    if ((promo !== null && (!Number.isFinite(promo) || promo <= 0 || promo > price)) ||
        (loyalty !== null && (!Number.isFinite(loyalty) || loyalty <= 0 || loyalty > price))) continue;
    covered.add(`${r.chain_code as string}:${r.ingredient_id as string}`);
    push({
      ingredientId: r.ingredient_id as string,
      productId: r.product_id as string,
      storeId: r.store_id as string,
      chain: r.chain_code as string,
      name: r.raw_name as string,
      packSize,
      price,
      promoPrice: promo,
      loyaltyPrice: loyalty,
      lowQuality: Boolean(r.is_low_quality),
      qualityScore: (r.quality_score as number | null) ?? null,
      source: r.source as PriceSource,
      validTo: (r.valid_to as string | null) ?? null,
      soldByWeight: Boolean(r.sold_by_weight),
    });
  }
  for (const b of baseline) {
    if (!staleChains.includes(b.chain_code) || covered.has(`${b.chain_code}:${b.ingredient_id}`) ||
        !Number.isFinite(Number(b.avg_price_per_unit)) || Number(b.avg_price_per_unit) <= 0) continue;
    const store = stores.find((s) => s.chain === b.chain_code);
    push({
      ingredientId: b.ingredient_id,
      productId: null,
      storeId: store?.id ?? null,
      chain: b.chain_code,
      name: b.ingredient_id,
      packSize: 1,
      price: Number(b.avg_price_per_unit),
      promoPrice: null,
      lowQuality: false,
      qualityScore: null,
      source: "baseline",
      validTo: null,
    });
  }
  const priced = new Set([...byIngredient.values()].flat().map((o) => o.chain));
  const storesWithoutPrices = stores.filter((s) => !priced.has(s.chain)).map((s) => s.name);
  return { byIngredient, staleChains, storesWithoutPrices };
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

import { z } from "zod";
import { db, must } from "../supabase.js";
import type { Ingredient, Offer, Preferences, PriceSource } from "../domain/types.js";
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
        aliases: ((r.ingredient_aliases as { alias: string }[] | null) ?? []).map((row) => row.alias),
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
    preferredIngredients: Array.isArray(p.preferred_ingredients) ? p.preferred_ingredients.filter((id): id is string => typeof id === "string" && /^[a-z0-9_]{1,80}$/.test(id)) : [],
    mealsPerDay: p.meals_per_day as number,
    avoidLowQuality: Boolean(p.avoid_low_quality),
    allowFromScratch: Boolean(p.allow_from_scratch),
    storeIds: (p.preferred_store_ids as string[]) ?? [],
    locale: profile?.locale ?? "bg",
    pantry: (p.pantry as string[] | undefined) ?? [],
    dietGroups: parseDietGroups(p.diet_groups),
    ...personalisation(p),
  };
}

const GOALS = ["balanced", "lose_weight", "gain_weight", "save_money"] as const;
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
  /** National median price per base unit and ingredient (every chain's 30-day baseline), for gaps. */
  nationalPrices?: Map<string, number>;
  /** Ingredients no chosen store has a price for, listed with an approximate price (see withEstimates). */
  estimatedIngredients?: string[];
}

/**
 * Rough shelf prices in EUR per base unit for the few ingredients no chain has a mapped price for yet (spices,
 * yeast, tofu, minced beef...). Only used when neither the chosen stores nor any chain's baseline has a price; the
 * line is labelled "approximate price" and real data replaces it as soon as products are mapped.
 */
export const REFERENCE_PRICES: Record<string, number> = {
  dry_yeast: 35, fresh_yeast: 6, baking_powder: 25, black_pepper: 28, paprika: 16, tofu: 10, chickpeas: 3.2,
  frozen_spinach: 3.5, beef_mince: 11, pork_mince: 7.5, mushrooms: 5.5,
};

/**
 * Everything a recipe needs goes on the list, priced or not. An ingredient none of the chosen stores has a price
 * for (the open data does not list it, or its products are not mapped yet) gets one line at the national median
 * per-unit price, or the reference price, bought by weight in the amount the menu needs, from the first chosen
 * store that has prices. Without this, a store whose feed lacks peppers or fresh tomatoes would rule out every
 * recipe that uses them and leave the planner a handful of egg-and-potato dishes.
 */
export function withEstimates(set: OfferSet, ingredients: Map<string, Ingredient>, stores: StoreInfo[]): OfferSet {
  const pricedStores = new Set([...set.byIngredient.values()].flat().map((o) => o.storeId));
  const home = stores.find((s) => pricedStores.has(s.id)) ?? stores[0];
  if (!home) return set;
  const byIngredient = new Map(set.byIngredient);
  const estimated: string[] = [];
  for (const ing of ingredients.values()) {
    if (byIngredient.get(ing.id)?.length) continue;
    const perUnit = set.nationalPrices?.get(ing.id) ?? REFERENCE_PRICES[ing.id];
    if (!perUnit || !Number.isFinite(perUnit) || perUnit <= 0) continue;
    byIngredient.set(ing.id, [{
      ingredientId: ing.id, productId: null, storeId: home.id, chain: home.chain, name: ing.id, packSize: 1,
      price: Math.max(0.01, Math.round(perUnit * 100) / 100), promoPrice: null, lowQuality: false, qualityScore: null,
      source: "baseline", validTo: null, soldByWeight: ing.baseUnit !== "pc",
    }]);
    estimated.push(ing.id);
  }
  return { ...set, byIngredient, estimatedIngredients: estimated };
}

/** Median of each ingredient's per-unit baseline across chains. */
export function nationalMedians(rows: BaselineRow[]): Map<string, number> {
  const by = new Map<string, number[]>();
  for (const r of rows) {
    const v = Number(r.avg_price_per_unit);
    if (Number.isFinite(v) && v > 0) by.set(r.ingredient_id, [...(by.get(r.ingredient_id) ?? []), v]);
  }
  return new Map([...by].map(([id, vs]) => {
    const s = [...vs].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return [id, s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2];
  }));
}

/** One current quote per (store, product). Page by product identity so new or removed
 * quotes cannot shift an offset and silently drop a different selected product. */
async function loadStoreOffers(storeId: string, onDate: string): Promise<OfferRow[]> {
  const pageSize = 500;
  const rows: OfferRow[] = [];
  let after: string | undefined;
  for (;;) {
    const request = db().rpc("current_offers_v2", { p_store_ids: [storeId], p_on: onDate })
      .order("product_id", { ascending: true }).limit(pageSize);
    if (after) request.gt("product_id", after);
    const page = must(await request, "load store offers") as OfferRow[];
    if (!page.length) return rows;
    rows.push(...page);
    if (page.length < pageSize) return rows;
    const last = page[page.length - 1]!.product_id;
    if (typeof last !== "string" || (after && last <= after)) throw new Error("Invalid store offer cursor");
    after = last;
  }
}

/**
 * Current offers for the chosen stores. A chain whose scraper has not succeeded in 48 h (layout
 * change, block, outage) is flagged "estimated prices", so the user knows to expect small
 * differences at the till; its offers that are still valid today are kept, and what they do not
 * cover is priced from `baseline_prices`.
 */
export async function loadOffers(stores: StoreInfo[], onDate: string): Promise<OfferSet> {
  const observedAt = new Date();
  const storeIds = [...new Set(stores.map((s) => s.id))];
  const chains = [...new Set(stores.map((s) => s.chain))];
  const [pages, ...freshness] = await Promise.all([
    Promise.all(storeIds.map(id => loadStoreOffers(id, onDate))),
    ...chains.map((c) => db().rpc("chain_data_fresh", { p_chain: c, p_max_age_hours: 48 })),
  ]);
  const selectedRows = pages.flatMap((page, index) => page.filter(row => row.store_id === storeIds[index] &&
    stores.some(store => store.id === row.store_id && store.chain === row.chain_code)));
  const [rows, baselineResult] = await Promise.all([
    identifyHeldArticles(selectedRows),
    db().from("baseline_prices").select("ingredient_id, chain_code, avg_price_per_unit, refreshed_at, sample_size"),
  ]);
  // Stale: no successful scrape in 48 h, or none of its prices is valid today. KZP prices are valid for about a day,
  // so one failed night leaves a chain "freshly scraped" but with nothing current; it must count as stale then too,
  // so its gaps come from its own baseline and the menu says the prices are approximate.
  const staleChains = staleChainsOf(chains, freshness.map((f) => f?.data === true), rows);
  // Every chain's baseline: the chosen chains' own for stale data, all of them for the national median of gaps.
  const baseline = usableBaselines(must(baselineResult, "load baseline prices") as BaselineSample[], observedAt);
  const set = assembleOffers(stores, rows, staleChains, baseline.filter((b) => staleChains.includes(b.chain_code)));
  return { ...set, nationalPrices: nationalMedians(baseline) };
}

export type OfferRow = Record<string, unknown>;

// BG3400, 2026-12-04. One products row per (chain_code, external_code) supplies all branches.
// Hold only the observed incorrect ingredient for each article. A corrected mapping is eligible.
const heldKauflandMappings = new Map([
  ["00088295", "dry_beans"],   // Luengo cooked beans, 570 g
  ["20614511", "carrots"],     // K-Bio carrot infant purée, 190 g
  ["20614533", "rice"],        // K-Bio vegetable, rice and chicken infant purée, 190 g
  ["00087686", "white_cheese"], // Cheese pastry, 120 g
]);
const heldKauflandIngredients = new Set(heldKauflandMappings.values());

/** current_offers_v2 returns a database UUID. Resolve the four retailer codes in this database. */
async function identifyHeldArticles(rows: OfferRow[]): Promise<OfferRow[]> {
  if (!rows.some(r => r.chain_code === "kaufland" && heldKauflandIngredients.has(r.ingredient_id as string))) return rows;
  const articles = must(await db().from("products").select("id, external_code")
    .eq("chain_code", "kaufland").in("external_code", [...heldKauflandMappings.keys()]), "verify Kaufland article identities") as { id: string; external_code: string }[];
  const codes = new Map(articles.map(p => [p.id, p.external_code]));
  return rows.map(r => {
    const code = r.chain_code === "kaufland" ? codes.get(r.product_id as string) : undefined;
    return code ? { ...r, external_code: code } : r;
  });
}

// Retailer feeds can misclassify lemon-scented dish detergent as fresh lemons.
const dishDetergentLabel = /(?:^|[^\p{L}])(?:пр\s*\.\s*съд\s*\.|препарат\s+за\s+(?:миене\s+на\s+)?съдове(?!\p{L}))/iu;

function isDishDetergent(row: OfferRow): boolean {
  return typeof row.raw_name === "string" && dishDetergentLabel.test(row.raw_name);
}

/** Freshness must count only rows that can also become grocery offers. */
function usableOffer(row: OfferRow): boolean {
  if (row.source !== "baseline" && (row.source !== "scraper" && row.source !== "kzp_open_data" ||
      typeof row.product_id !== "string" || !row.product_id.trim())) return false;
  if (row.chain_code === "kaufland" && typeof row.ingredient_id === "string" &&
      heldKauflandMappings.get(row.external_code as string) === row.ingredient_id) return false;
  if (isDishDetergent(row)) return false;
  const packSize = Number(row.pack_size), price = Number(row.price_eur);
  if (row.pack_size == null || !Number.isFinite(packSize) || packSize <= 0 ||
      row.price_eur == null || !Number.isFinite(price) || price <= 0) return false;
  return [row.promo_price_eur, row.loyalty_price_eur].every(value =>
    value == null || (Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) <= price));
}

/** Chains to treat as stale: no successful scrape within the window, or no price valid on the planning day. */
export function staleChainsOf(chains: string[], scrapedRecently: boolean[], rows: OfferRow[]): string[] {
  const current = new Set(rows.filter(r => r.source !== "baseline" && usableOffer(r)).map((r) => r.chain_code as string));
  return chains.filter((c, i) => !scrapedRecently[i] || !current.has(c));
}
export interface BaselineRow { ingredient_id: string; chain_code: string; avg_price_per_unit: number }
export interface BaselineSample extends BaselineRow { refreshed_at?: unknown; sample_size?: unknown }

/** Retained aggregates expire after 30 days, independently of the menu's planning date.
 * Allow at most five minutes of clock skew; missing/invalid metadata cannot establish freshness.
 * Filter once before both stale-chain offers and national medians consume the same samples.
 */
export function usableBaselines(rows: BaselineSample[], now: Date): BaselineRow[] {
  const observed = now.getTime();
  if (!Number.isFinite(observed)) return [];
  return rows.filter((row) => {
    if (typeof row.refreshed_at !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(row.refreshed_at) ||
        typeof row.sample_size !== "number" || !Number.isSafeInteger(row.sample_size) || row.sample_size <= 0 ||
        !Number.isFinite(row.avg_price_per_unit) || row.avg_price_per_unit <= 0) return false;
    // Date.parse normalizes impossible dates (e.g. February 30); reject those explicitly.
    const [year, month, day, hour, minute, second] = row.refreshed_at.slice(0, 19).split(/[-T:]/).map(Number);
    if (month! < 1 || month! > 12 || day! < 1 ||
        day! > new Date(Date.UTC(year!, month!, 0)).getUTCDate() ||
        hour! > 23 || minute! > 59 || second! > 59) return false;
    const refreshed = Date.parse(row.refreshed_at);
    const age = observed - refreshed;
    return Number.isFinite(refreshed) && age >= -5 * 60_000 && age <= 30 * 24 * 60 * 60_000;
  });
}


/** The offer set from the database rows (pure, so the rules are testable). */
export function assembleOffers(stores: StoreInfo[], rows: OfferRow[], staleChains: string[], baseline: BaselineRow[]): OfferSet {
  const byIngredient = new Map<string, Offer[]>();
  const push = (o: Offer) => byIngredient.set(o.ingredientId, [...(byIngredient.get(o.ingredientId) ?? []), o]);
  const covered = new Set<string>(); // "chain:ingredient" with a real offer
  const selected = new Map(stores.map(store => [store.id, store.chain]));
  for (const r of rows) {
    if (!selected.has(r.store_id as string) || selected.get(r.store_id as string) !== r.chain_code || !usableOffer(r)) continue;
    // Reject invalid price and pack data before it can affect grocery totals or suppress a baseline.
    const packSize = Number(r.pack_size);
    const price = Number(r.price_eur);
    const promo = r.promo_price_eur == null ? null : Number(r.promo_price_eur);
    const loyalty = r.loyalty_price_eur == null ? null : Number(r.loyalty_price_eur);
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
  const priced = new Set([...byIngredient.values()].flat().map((o) => o.storeId));
  const storesWithoutPrices = stores.filter((s) => !priced.has(s.id)).map((s) => s.name);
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

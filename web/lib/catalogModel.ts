/** Reusable, cautious catalog projection over the existing public Supabase tables.
 * A price record is NOT proof of store inventory or nutritional certification.
 */
export type Confidence = "confirmed" | "tentative" | "missing";
export interface ProductRaw {
  id: string; chain_code: string; external_code: string; raw_name: string;
  brand: string | null; ingredient_id: string | null; pack_size: number | string | null;
  pack_unit: string | null; quality_score: number | null; is_low_quality: boolean;
  image_url: string | null; updated_at: string; sold_by_weight: boolean;
}
export interface PriceRaw {
  product_id: string; store_id: string | null; price_eur: number | string;
  promo_price_eur: number | string | null; loyalty_price_eur: number | string | null;
  observed_at: string; valid_from: string; valid_to: string | null;
  source: string; quarantined: boolean;
}
export interface IngredientRaw { id: string; name_bg: string; category: string }
export interface CatalogProduct extends ProductRaw {
  category: string | null; priceEur: number | null; loyaltyEur: number | null;
  previousPriceEur: number | null; priceChangedEur: number | null;
  priceObservedAt: string | null; priceSource: string | null;
  confidence: Confidence; missing: string[]; specialTags: string[];
  availability: "unknown";
}
export interface CatalogStats {
  chain: string; count: number; mapped: number; unmapped: number;
}
export interface CatalogFilters {
  query: string; chain: string; category: string; special: string; page: number;
}

export function sanitizeCatalogFilters(input: Record<string, string | string[] | undefined>,
  validChains: string[], validCategories: string[]): CatalogFilters {
  const scalar = (key: string) => typeof input[key] === "string" ? input[key] as string : "";
  const q = scalar("q").replace(/[%_*(),]/g, " ").trim().slice(0, 75);
  const chain = validChains.includes(scalar("chain")) ? scalar("chain") : "all";
  const category = validCategories.includes(scalar("category")) ? scalar("category") : "all";
  const special = Object.prototype.hasOwnProperty.call(SPECIALS, scalar("special"))
    ? scalar("special") : "all";
  const parsed = Number(scalar("page"));
  const page = Number.isSafeInteger(parsed) && parsed >= 1 ? Math.min(parsed, 10000) : 1;
  return { query: q, chain, category, special, page };
}

const validEuro = (value: unknown): number | null => {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 1000 ? Math.round((n + Number.EPSILON) * 100) / 100 : null;
};
const ms = (value: string | null | undefined): number => value ? Date.parse(value) : Number.NaN;
const fresh = (time: string, nowMs: number): boolean => {
  const at = ms(time);
  return Number.isFinite(at) && at <= nowMs + 5 * 60_000 && nowMs - at <= 48 * 3600_000;
};
export const SPECIALS = {
  all: "All special categories",
  organic: "Organic / bio label",
  vegan: "Vegan label",
  glutenfree: "Gluten-free label",
  lactosefree: "Lactose-free label",
  baby: "Baby food label",
  seasonal: "Seasonal label",
  weighted: "Sold by weight",
  promo: "Promotion price in feed",
  loyalty: "Loyalty price in feed",
} as const;
export type Special = keyof typeof SPECIALS;

export function specialTags(p: ProductRaw, price: PriceRaw | null): string[] {
  const name = p.raw_name.toLocaleLowerCase("bg");
  const labels: [string, RegExp][] = [
    ["Organic", /(?:\borganic\b|\bbio\b|(?:^|[^\p{L}])био(?:$|[^\p{L}])|биологичн)/iu],
    ["Vegan", /(?:\bvegan\b|веган)/iu],
    ["Gluten free", /(?:gluten[ -]?free|без\s+глутен)/iu],
    ["Lactose free", /(?:lactose[ -]?free|без\s+лактоза)/iu],
    ["Baby", /(?:бебешк|за\s+бебе|baby\s+food)/iu],
    ["Seasonal", /(?:коледн|великден|хелоуин|seasonal)/iu],
  ];
  const tags = labels.filter(([, exp]) => exp.test(name)).map(([label]) => label);
  if (p.sold_by_weight) tags.push("By weight");
  const base = validEuro(price?.price_eur);
  const promo = validEuro(price?.promo_price_eur);
  const loyalty = validEuro(price?.loyalty_price_eur);
  if (promo !== null && base !== null && promo < base) tags.push("Promotion");
  if (loyalty !== null && base !== null && loyalty < base) tags.push("Loyalty");
  return tags;
}

export function buildCatalogProducts(products: ProductRaw[], prices: PriceRaw[], ingredients: IngredientRaw[],
  now = new Date()): CatalogProduct[] {
  const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));
  const priceMap = new Map<string, PriceRaw[]>();
  for (const p of prices) {
    if (p.quarantined || validEuro(p.price_eur) === null) continue;
    if (!Number.isFinite(ms(p.observed_at)) || ms(p.observed_at) > now.getTime() + 5 * 60_000) continue;
    const day = now.toISOString().slice(0, 10);
    if (p.valid_from > day || (p.valid_to !== null && p.valid_to < day)) continue;
    const group = priceMap.get(p.product_id) ?? [];
    group.push(p);
    priceMap.set(p.product_id, group);
  }
  return products.map((p): CatalogProduct => {
    const rows = (priceMap.get(p.id) ?? []).sort((a, b) => ms(b.observed_at) - ms(a.observed_at));
    // Compare prices only for the SAME location. Different shops do not form a trend.
    const latestByStore = new Map<string, PriceRaw>();
    for (const row of rows) {
      const store = row.store_id ?? "_chain";
      if (!latestByStore.has(store)) latestByStore.set(store, row);
    }
    const effectiveOffer = (offer: PriceRaw): number => {
      const base = validEuro(offer.price_eur);
      const promo = validEuro(offer.promo_price_eur);
      return base === null ? Infinity : promo !== null && promo < base ? promo : base;
    };
    const current = [...latestByStore.values()].sort((a, b) =>
      effectiveOffer(a) - effectiveOffer(b))[0] ?? null;
    const base = validEuro(current?.price_eur);
    const promo = validEuro(current?.promo_price_eur);
    const effective = base === null ? null : promo !== null && promo < base ? promo : base;
    const loyaltyRaw = validEuro(current?.loyalty_price_eur);
    const loyalty = loyaltyRaw !== null && base !== null && loyaltyRaw < base ? loyaltyRaw : null;
    const history = current ? rows.filter((x) => (x.store_id ?? "_chain") === (current.store_id ?? "_chain") &&
      x.observed_at !== current.observed_at) : [];
    const prev = history[0] ?? null;
    const prevBase = validEuro(prev?.price_eur);
    const prevPromo = validEuro(prev?.promo_price_eur);
    const previous = prevBase === null ? null : prevPromo !== null && prevPromo < prevBase ? prevPromo : prevBase;
    const delta = effective !== null && previous !== null
      ? Math.round((effective - previous) * 100) / 100 : null;
    const missing = [
      ...(!p.ingredient_id || !ingredientMap.has(p.ingredient_id) ? ["Ingredient mapping"] : []),
      ...(effective === null ? ["Current price"] : []),
    ];
    const confidence: Confidence = effective === null ? "missing" :
      !missing.length && current && fresh(current.observed_at, now.getTime()) && !p.is_low_quality
        ? "confirmed" : "tentative";
    return { ...p, category: p.ingredient_id ? ingredientMap.get(p.ingredient_id)?.category ?? null : null,
      priceEur: effective, loyaltyEur: loyalty, previousPriceEur: previous,
      priceChangedEur: delta, priceObservedAt: current?.observed_at ?? null,
      priceSource: current?.source ?? null, confidence, missing,
      specialTags: specialTags(p, current), availability: "unknown" };
  });
}

/** Inferred badges are only name/offer hints, never certification or live inventory. */
export function matchesSpecial(p: CatalogProduct, special: Special): boolean {
  const tag: Record<Exclude<Special, "all">, string> = {
    organic: "Organic", vegan: "Vegan", glutenfree: "Gluten free",
    lactosefree: "Lactose free", baby: "Baby", seasonal: "Seasonal",
    weighted: "By weight", promo: "Promotion", loyalty: "Loyalty",
  };
  return special === "all" || p.specialTags.includes(tag[special]);
}

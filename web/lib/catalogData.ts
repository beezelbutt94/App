import "server-only";
import { sessionClient } from "./supabase";
import { buildCatalogProducts, SPECIALS, type CatalogFilters, type CatalogProduct, type CatalogStats,
  type IngredientRaw, type PriceRaw, type ProductRaw, type Special } from "./catalogModel";

export const CATALOG_PAGE_SIZE = 48;
export interface CatalogSnapshot {
  items: CatalogProduct[];
  filters: CatalogFilters;
  chains: { code: string; name: string }[];
  categories: string[];
  stats: CatalogStats[];
  count: number;
  pageCount: number;
  loaded: boolean;
  error: string | null;
  observedAt: string;
}

const SPECIAL_PATTERNS: Partial<Record<Special, string>> = {
  organic: "raw_name.ilike.%био%,raw_name.ilike.%organic%,raw_name.ilike.%bio%",
  vegan: "raw_name.ilike.%веган%,raw_name.ilike.%vegan%",
  glutenfree: "raw_name.ilike.%без глутен%,raw_name.ilike.%gluten-free%",
  lactosefree: "raw_name.ilike.%без лактоза%,raw_name.ilike.%lactose-free%",
  baby: "raw_name.ilike.%бебеш%,raw_name.ilike.%baby food%",
  seasonal: "raw_name.ilike.%колед%,raw_name.ilike.%великден%,raw_name.ilike.%seasonal%",
};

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

export async function loadCatalog(input: Record<string, string | string[] | undefined>): Promise<CatalogSnapshot> {
  // Caller must invoke requireAdmin() FIRST. This client carries the existing signed-in user's
  // RLS-protected session; no service-role key or new public endpoint is required.
  const client = await sessionClient();
  const [chainRes, ingredientRes] = await Promise.all([
    client.from("chains").select("code,name").order("name"),
    client.from("ingredients").select("id,name_bg,category").limit(200),
  ]);
  if (chainRes.error || ingredientRes.error) {
    throw new Error("Catalogue lookup failed (database unavailable or session expired)");
  }
  const chains = (chainRes.data ?? []) as { code: string; name: string }[];
  const ingredients = (ingredientRes.data ?? []) as IngredientRaw[];
  const categories = [...new Set(ingredients.map((i) => i.category))].sort();
  const filters = sanitizeCatalogFilters(input, chains.map((c) => c.code), categories);

  // Main queries are paginated and filtered ON THE SERVER. Do not read the whole catalogue
  // into the browser, and never make unsanitized PostgREST expressions from free-form input.
  let query = client.from("products")
    .select("id,chain_code,external_code,raw_name,brand,ingredient_id,pack_size,pack_unit,quality_score,is_low_quality,image_url,updated_at,sold_by_weight",
      { count: "exact" });
  if (filters.chain !== "all") query = query.eq("chain_code", filters.chain);
  if (filters.query) query = query.ilike("raw_name", "%" + filters.query + "%");
  if (filters.category !== "all") {
    const ids = ingredients.filter((i) => i.category === filters.category).map((i) => i.id);
    if (ids.length) query = query.in("ingredient_id", ids);
  }
  if (filters.special === "weighted") query = query.eq("sold_by_weight", true);
  const specialPattern = SPECIAL_PATTERNS[filters.special as Special];
  if (specialPattern) query = query.or(specialPattern);

  const offset = (filters.page - 1) * CATALOG_PAGE_SIZE;
  const productRes = await query.order("updated_at", { ascending: false })
    .range(offset, offset + CATALOG_PAGE_SIZE - 1);
  if (productRes.error) throw new Error("Catalogue product search unavailable");
  const products = (productRes.data ?? []) as ProductRaw[];
  const ids = products.map((p) => p.id);
  let prices: PriceRaw[] = [];
  if (ids.length) {
    // The last 60 days of verified feed observations allow price movement from the same shop
    // to be compared without assuming inventory availability.
    const earliest = new Date(Date.now() - 60 * 24 * 3600_000).toISOString();
    const priceRes = await client.from("prices")
      .select("product_id,store_id,price_eur,promo_price_eur,loyalty_price_eur,observed_at,valid_from,valid_to,source,quarantined")
      .in("product_id", ids).eq("quarantined", false).gte("observed_at", earliest)
      .order("observed_at", { ascending: false }).limit(1000);
    if (priceRes.error) throw new Error("Catalogue prices unavailable");
    prices = (priceRes.data ?? []) as PriceRaw[];
  }
  // Counts are computed against the live database (including unmapped candidates), not
  // hardcoded as a marketing claim or inferred from this one page of products.
  const stats = await Promise.all(chains.map(async (chain): Promise<CatalogStats> => {
    const [all, mapped] = await Promise.all([
      client.from("products").select("id", { head: true, count: "exact" }).eq("chain_code", chain.code),
      client.from("products").select("id", { head: true, count: "exact" }).eq("chain_code", chain.code)
        .not("ingredient_id", "is", null),
    ]);
    if (all.error || mapped.error) return { chain: chain.code, count: 0, mapped: 0, unmapped: 0 };
    const count = all.count ?? 0, mappedCount = mapped.count ?? 0;
    return { chain: chain.code, count, mapped: mappedCount, unmapped: Math.max(0, count - mappedCount) };
  }));
  return {
    items: buildCatalogProducts(products, prices, ingredients, new Date()),
    filters, chains, categories, stats,
    count: productRes.count ?? 0, pageCount: Math.ceil((productRes.count ?? 0) / CATALOG_PAGE_SIZE),
    loaded: true, error: null, observedAt: new Date().toISOString(),
  };
}

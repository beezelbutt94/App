/** Pure validation boundary for a bounded offline promotional snapshot. */
export interface PromotionRow {
  id: number | string;
  product_id: string;
  store_id: string | null;
  valid_from: string;
  valid_to: string | null;
  observed_at: string;
  source: "scraper" | "kzp_open_data" | "baseline";
  price_eur: number | string;
  promo_price_eur: number | string | null;
  products: { raw_name?: string } | { raw_name?: string }[] | null;
  stores: { name?: string } | { name?: string }[] | null;
}

export interface PromoSnapshot {
  id: string;
  product_id: string;
  store_id: string;
  store_name: string;
  title: string;
  regular_price_eur: number;
  promo_price_eur: number;
  image_url: null;
  valid_from: string;
  valid_until: string;
  observed_at: string;
}

export function safePromoSnapshot(rows: PromotionRow[], today: string, allowedStores: Set<string>): PromoSnapshot[] {
  const out: PromoSnapshot[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const product = Array.isArray(row.products) ? row.products[0] : row.products;
    const title = product?.raw_name?.trim();
    const store = Array.isArray(row.stores) ? row.stores[0] : row.stores;
    const storeName = store?.name?.trim();
    const regular = Number(row.price_eur);
    const promo = Number(row.promo_price_eur);
    const id = String(row.id);
    if (!row.store_id || !allowedStores.has(row.store_id) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.valid_from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.valid_to ?? "") ||
      row.valid_from > today || row.valid_to! < today ||
      row.source === "baseline" ||
      !storeName || storeName.length > 160 || !title || title.length > 220 || !Number.isFinite(regular) || !Number.isFinite(promo) ||
      regular <= 0 || promo <= 0 || promo >= regular ||
      !/^[1-9]\d{0,15}$/.test(id) || !Number.isFinite(Date.parse(row.observed_at)) ||
      !row.product_id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, product_id: row.product_id, store_id: row.store_id,
      store_name: storeName, title,
      regular_price_eur: regular, promo_price_eur: promo,
      image_url: null, valid_from: row.valid_from,
      valid_until: row.valid_to!, observed_at: row.observed_at,
    });
  }
  return out;
}

/** Minimal user-scoped offline flyer snapshot; never serves quarantined or old offers.
 * All queries run on the server. No arbitrary store IDs accepted from the caller.
 * Image URLs deliberately excluded until origin rights and cache policy are verified.
 */
import { HttpError, handle, json } from "../../src/http.js";
import { db, must, requireUser } from "../../src/supabase.js";
import { safePromoSnapshot, type PromotionRow } from "../../src/domain/promoSnapshot.js";

// Any canonical uuid (stores.id is a Postgres uuid, so its version nibble is not guaranteed).
const STORE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sofiaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const prefs = must(
    await db().from("preferences").select("preferred_store_ids").eq("user_id", user.id).maybeSingle(),
    "load selected stores",
  ) as { preferred_store_ids?: unknown } | null;
  const ids = prefs?.preferred_store_ids;
  if (ids == null) return json({ items: [], as_of: sofiaToday() });
  if (!Array.isArray(ids) || ids.length > 3 || ids.some((s) => typeof s !== "string" || !STORE_ID.test(s))) {
    throw new HttpError(409, "invalid_store_preferences", "Choose valid stores before syncing promotions");
  }
  if (!ids.length) return json({ items: [], as_of: sofiaToday() });
  const today = sofiaToday();
  const now = new Date();
  const minObserved = new Date(now.getTime() - 48 * 3600_000).toISOString();
  const maxObserved = new Date(now.getTime() + 5 * 60_000).toISOString();
  const result = await db().from("prices")
    .select("id,product_id,store_id,valid_from,valid_to,observed_at,source,price_eur,promo_price_eur,products!inner(raw_name),stores!inner(name)")
    .in("store_id", ids).eq("quarantined", false)
    .in("source", ["scraper", "kzp_open_data"])
    .lte("valid_from", today).gte("valid_to", today)
    .gte("observed_at", minObserved).lte("observed_at", maxObserved)
    .not("promo_price_eur", "is", null)
    .order("observed_at", { ascending: false }).limit(200);
  const rows = must(result, "load current promotions") as PromotionRow[];
  return json({ items: safePromoSnapshot(rows, today, new Set(ids)), as_of: today });
});

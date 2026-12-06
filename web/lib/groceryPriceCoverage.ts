/**
 * A recorded shelf price and an estimated baseline may both contribute to planner totals,
 * but only the former may be presented as a verified item price. "Confirmed" here refers
 * to source type; current store availability and validity must still be checked by the user.
 */
export type GroceryPriceLine = { cost_eur: number; price_source: string };
export function priceKind(source: string | null, value: number | null): "recorded" | "estimate" | "unknown" {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "unknown";
  if (source === "baseline") return "estimate";
  return source === "scraper" || source === "kzp_open_data" ? "recorded" : "unknown";
}
export function priceLabel(source: string | null, value: number | null): string {
  switch (priceKind(source, value)) {
    case "recorded": return source === "scraper" ? "Записана каталожна цена" : "Публични ценови данни";
    case "estimate": return "Ориентировъчна оценка — без точна цена";
    default: return "Непотвърдена цена";
  }
}
export function priceCoverage(items: GroceryPriceLine[]) {
  let confirmedCount = 0;
  let estimatedCount = 0;
  let unknownCount = 0;
  for (const item of items) {
    const kind = priceKind(item.price_source, item.cost_eur);
    if (kind === "recorded") confirmedCount++;
    else if (kind === "estimate") estimatedCount++;
    else unknownCount++;
  }
  return { confirmedCount, estimatedCount, unknownCount, hasUnverified: estimatedCount + unknownCount > 0 };
}

/** Compare the saved total with the complete set of line amounts, in cents. */
export function savedBasketTotal(total: unknown, items: GroceryPriceLine[], truncated = false): number | null {
  if (!items.length || truncated || typeof total !== "number" || !Number.isFinite(total)) return null;
  let cents = 0;
  for (const item of items) {
    if (priceKind(item.price_source, item.cost_eur) === "unknown") return null;
    cents += Math.round(item.cost_eur * 100);
  }
  return Math.round(total * 100) === cents ? cents / 100 : null;
}

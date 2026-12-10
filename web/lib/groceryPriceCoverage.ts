/**
 * A recorded shelf price and an estimated baseline may both contribute to planner totals,
 * but only the former may be presented as a verified item price. "Confirmed" here refers
 * to source type; current store availability and validity must still be checked by the user.
 */
export type GroceryPriceLine = { cost_eur: number; price_source: string };
export function priceCoverage(items: GroceryPriceLine[]) {
  let confirmedCount = 0;
  let estimatedCount = 0;
  let unknownCount = 0;
  for (const item of items) {
    const cost = item.cost_eur;
    if (typeof cost !== "number" || !Number.isFinite(cost) || cost <= 0) {
      unknownCount++;
    } else if (item.price_source === "baseline") {
      estimatedCount++;
    } else if (item.price_source === "scraper" || item.price_source === "kzp_open_data") {
      confirmedCount++;
    } else {
      unknownCount++;
    }
  }
  return { confirmedCount, estimatedCount, unknownCount, hasUnverified: estimatedCount + unknownCount > 0 };
}

// Sum the displayed cents. A stored grand total alone cannot prove the item list is complete.
export function priceTotals(items: GroceryPriceLine[]) {
  let recorded = 0, estimated = 0, unknown = 0;
  for (const item of items) {
    const cents = Math.round(item.cost_eur * 100);
    if (typeof item.cost_eur !== "number" || cents <= 0 || !Number.isSafeInteger(cents)) unknown++;
    else if (item.price_source === "baseline") estimated += cents;
    else if (item.price_source === "scraper" || item.price_source === "kzp_open_data") recorded += cents;
    else unknown++;
  }
  return { recorded, estimated, unknown };
}

export function reconciledCost(items: GroceryPriceLine[], total: number | null): number | null {
  const {recorded, estimated, unknown} = priceTotals(items);
  const sum = recorded + estimated;
  return items.length && !unknown && Number.isSafeInteger(sum) &&
    typeof total === "number" && Math.round(total * 100) === sum ? sum / 100 : null;
}

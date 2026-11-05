/** Price provenance is a display-level warning, never a substitute for server-side offer validation. */
export type PriceRow = { price_source: string | null; cost_eur: unknown };
export type BasketPriceSummary = {
  observed: number;
  estimated: number;
  unknown: number;
  hasUnverifiedPrices: boolean;
};

export function safeEuroAmount(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || value.trim() === "")) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function priceSourceLabel(source: string | null): string {
  if (source === "baseline") return "Ориентировъчна";
  if (source === "scraper" || source === "kzp_open_data") return "Наблюдавана";
  return "Неизвестна";
}

export function classifyBasketPrices(rows: PriceRow[]): BasketPriceSummary {
  let observed = 0;
  let estimated = 0;
  let unknown = 0;
  for (const row of rows) {
    if (safeEuroAmount(row.cost_eur) === null) {
      unknown++;
    } else if (row.price_source === "baseline") {
      estimated++;
    } else if (row.price_source === "scraper" || row.price_source === "kzp_open_data") {
      observed++;
    } else {
      unknown++;
    }
  }
  return { observed, estimated, unknown, hasUnverifiedPrices: rows.length === 0 || estimated > 0 || unknown > 0 };
}

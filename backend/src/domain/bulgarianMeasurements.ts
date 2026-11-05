/** Verified Bulgarian grocery package conversion; never guess a tub/bunch/block mass.
 * Conversion is an input boundary for the recipe ingestion flow. The authoritative
 * recipe store continues to use standardized kg/l/pc amounts for costs and macros.
 */
export type BaseUnit = "kg" | "l" | "pc";
export type ColloquialUnit = "връзка" | "кофичка" | "буца" | "пакет" | "брой" | "с.л." | "ч.л.";

export interface VerifiedMeasurement {
  ingredientId: string;
  localUnit: ColloquialUnit;
  productCode: string | null;
  quantityPerUnit: number;
  baseUnit: BaseUnit;
  validFrom: string;
  validUntil: string | null;
  sourceUrl: string;
  verifiedAt: string;
}

export interface ConversionResult {
  quantity: number;
  baseUnit: BaseUnit;
  ingredientId: string;
  sourceUrl: string;
}

export function convertBulgarianMeasure(
  ingredientId: string,
  localUnit: ColloquialUnit,
  count: number,
  productCode: string | null,
  referenceDate: string,
  verified: readonly VerifiedMeasurement[],
): ConversionResult | null {
  if (!Number.isFinite(count) || count <= 0 || count > 10000 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(referenceDate)) return null;
  const eligible = verified.filter((m) =>
    m.ingredientId === ingredientId && m.localUnit === localUnit &&
    m.productCode === productCode &&
    // "брой" is the only allowed generic unit; packages are SKU-specific.
    (localUnit === "брой" || Boolean(productCode)) &&
    /^https:\/\//.test(m.sourceUrl) && m.verifiedAt.length > 0 &&
    m.validFrom <= referenceDate && (m.validUntil == null || m.validUntil >= referenceDate) &&
    Number.isFinite(m.quantityPerUnit) && m.quantityPerUnit > 0 &&
    m.quantityPerUnit <= 10000
  );
  if (eligible.length !== 1) return null; // ambiguous conversion is not a price or nutrition fact
  const item = eligible[0]!;
  const quantity = count * item.quantityPerUnit;
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) return null;
  return { ingredientId, quantity, baseUnit: item.baseUnit, sourceUrl: item.sourceUrl };
}

/**
 * Offline-first shopping rules shared by the shopping screen, the sync endpoint and their tests.
 * Pure functions only: no IndexedDB, no network, so every rule here is unit-tested.
 */

import { priceKind } from "./groceryPriceCoverage";

export type ShoppingItem = {
  id: string;
  display_name: string;
  quantity_needed: number;
  unit: string;
  packs: number;
  cost_eur: number;
  regular_cost_eur?: number | null;
  is_promo?: boolean | null;
  price_source: string;
  checked: boolean;
  category?: string | null;
  store_id?: string | null;
};

/** One local tick or untick waiting to reach the server. One record per item: the latest tap wins. */
export type CheckChange = { id: string; menuId: string; checked: boolean; at: number };

/** Walk order through a store, mirroring public.aisle_categories.default_order. */
export const AISLES: ReadonlyArray<{ code: string; label: string }> = [
  { code: "produce", label: "Плодове и зеленчуци" },
  { code: "bakery", label: "Пекарна" },
  { code: "meat", label: "Месо" },
  { code: "fish", label: "Риба" },
  { code: "dairy", label: "Млечни продукти" },
  { code: "eggs", label: "Яйца" },
  { code: "frozen", label: "Замразени" },
  { code: "grains", label: "Зърнени и тестени" },
  { code: "legumes", label: "Бобови" },
  { code: "plant_protein", label: "Растителни протеини" },
  { code: "pantry", label: "Бакалия" },
  { code: "other", label: "Други" },
];
const AISLE_INDEX = new Map(AISLES.map((aisle, index) => [aisle.code, index]));
const OTHER = AISLES.length - 1;

export const MAX_CHECK_BATCH = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AisleSection<T> = { code: string; label: string; items: T[]; remaining: number };

/** Items grouped in store walk order; inside an aisle what is still to buy comes first, then by name. */
export function aisleSections<T extends Pick<ShoppingItem, "category" | "checked" | "display_name">>(
  items: readonly T[],
): AisleSection<T>[] {
  const buckets = new Map<number, T[]>();
  for (const item of items) {
    const index = AISLE_INDEX.get((item.category ?? "").trim().toLowerCase()) ?? OTHER;
    const bucket = buckets.get(index);
    if (bucket) bucket.push(item); else buckets.set(index, [item]);
  }
  return [...buckets].sort(([a], [b]) => a - b).map(([index, bucket]) => ({
    code: AISLES[index]!.code,
    label: AISLES[index]!.label,
    items: [...bucket].sort((a, b) =>
      Number(a.checked) - Number(b.checked) || a.display_name.localeCompare(b.display_name, "bg")),
    remaining: bucket.filter((item) => !item.checked).length,
  }));
}

/** The queue after one more tap: an item has at most one pending change, the most recent. */
export function queueChange(pending: readonly CheckChange[], change: CheckChange): CheckChange[] {
  return [...pending.filter((p) => p.id !== change.id), change];
}

/** A server or cached list as the shopper should see it: their own unsynced taps win until acknowledged. */
export function applyPending<T extends Pick<ShoppingItem, "id" | "checked">>(
  items: readonly T[], pending: readonly Pick<CheckChange, "id" | "checked">[],
): T[] {
  if (!pending.length) return [...items];
  const local = new Map(pending.map((p) => [p.id, p.checked]));
  return items.map((item) => {
    const checked = local.get(item.id);
    return checked === undefined || checked === item.checked ? item : { ...item, checked };
  });
}

export function batches<T>(items: readonly T[], size = MAX_CHECK_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export type ParsedBatch =
  | { ok: true; changes: { id: string; checked: boolean }[] }
  | { ok: false; error: string };

/** Validates the sync request body. Duplicate ids collapse to the last entry, as in the local queue. */
export function parseCheckBatch(raw: unknown): ParsedBatch {
  const list = raw && typeof raw === "object" ? (raw as { changes?: unknown }).changes : null;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, error: "Липсват промени." };
  if (list.length > MAX_CHECK_BATCH) return { ok: false, error: "Твърде много промени в една заявка." };
  const byId = new Map<string, boolean>();
  for (const entry of list) {
    const id = entry && typeof entry === "object" ? (entry as { id?: unknown }).id : null;
    const checked = entry && typeof entry === "object" ? (entry as { checked?: unknown }).checked : null;
    if (typeof id !== "string" || !UUID.test(id) || typeof checked !== "boolean") {
      return { ok: false, error: "Невалидна промяна." };
    }
    byId.set(id.toLowerCase(), checked);
  }
  return { ok: true, changes: [...byId].map(([id, checked]) => ({ id, checked })) };
}



/** A saving is shown only for a promotion with a recorded shop price; estimates never count as savings. */
export function verifiedSaving(item: Pick<ShoppingItem, "is_promo" | "price_source" | "cost_eur" | "regular_cost_eur">): number {
  if (!item.is_promo || priceKind(item.price_source,item.cost_eur) !== "recorded") return 0;
  const regular = Number(item.regular_cost_eur), cost = Number(item.cost_eur);
  if (!Number.isFinite(regular) || !Number.isFinite(cost) || regular <= cost) return 0;
  return Math.round((regular - cost) * 100) / 100;
}

export type ShoppingProgress = { done: number; total: number; remainingVerifiedEur: number; remainingUnpriced: number };

/** Progress for the header: what is left to buy, with only recorded shop prices summed. */
export function shoppingProgress(items: readonly ShoppingItem[]): ShoppingProgress {
  let done = 0, remainingVerifiedEur = 0, remainingUnpriced = 0;
  for (const item of items) {
    if (item.checked) { done++; continue; }
    const cost = Number(item.cost_eur);
    if (priceKind(item.price_source,item.cost_eur) === "recorded") remainingVerifiedEur += cost;
    else remainingUnpriced++;
  }
  return { done, total: items.length, remainingVerifiedEur: Math.round(remainingVerifiedEur * 100) / 100, remainingUnpriced };
}

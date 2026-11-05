/**
 * Public *read-only* catalogue delta contract. Authorization and database lookups
 * belong exclusively to server API routes. Cursor is opaque transport state, not
 * an authentication token and not a promise of food/allergen safety.
 */
export const NIL_RECIPE_ID = "00000000-0000-0000-0000-000000000000";
export const RECIPE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type CatalogChange = {
  epoch: number;
  recipe_id: string;
  recipe_version_id: string | null;
  action: "upsert" | "delete";
};
export type CatalogCursor = {
  snapshotEpoch: number;
  epoch: number;
  recipeId: string;
};
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
export const MAX_CURSOR_BYTES = 256;

export function safeCatalogEpoch(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("unsafe_catalog_epoch");
  return n;
}

/** Incremental sync starts strictly AFTER the client's fully committed epoch. */
export function catalogSinceEpoch(raw: string | null): number {
  if (raw === null) return 0; // fresh install / full rebuild
  if (!/^(?:0|[1-9]\\d*)$/.test(raw)) throw new Error("invalid_since_epoch");
  return safeCatalogEpoch(raw);
}

export function catalogPageSize(raw: string | null): number {
  if (raw === null) return DEFAULT_PAGE_SIZE;
  if (!/^[1-9]\d{0,2}$/.test(raw)) throw new Error("invalid_page_size");
  const count = Number(raw);
  if (!Number.isInteger(count) || count > MAX_PAGE_SIZE) throw new Error("invalid_page_size");
  return count;
}

export function decodeCatalogCursor(raw: string): CatalogCursor {
  if (!raw || raw.length > MAX_CURSOR_BYTES || !/^[A-Za-z0-9_-]+$/.test(raw)) {
    throw new Error("invalid_catalog_cursor");
  }
  let parsed: unknown;
  try {
    if (Buffer.from(raw, "base64url").toString("base64url") !== raw) {
      throw new Error("invalid_catalog_cursor");
    }
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    throw new Error("invalid_catalog_cursor");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid_catalog_cursor");
  const obj = parsed as Record<string, unknown>;
  if (Object.keys(obj).sort().join(",") !== "epoch,recipeId,snapshotEpoch") {
    throw new Error("invalid_catalog_cursor");
  }
  const snapshotEpoch = safeCatalogEpoch(obj.snapshotEpoch);
  const epoch = safeCatalogEpoch(obj.epoch);
  const recipeId = obj.recipeId;
  if (epoch > snapshotEpoch || typeof recipeId !== "string" ||
      (recipeId !== NIL_RECIPE_ID && !RECIPE_UUID.test(recipeId))) {
    throw new Error("invalid_catalog_cursor");
  }
  return { snapshotEpoch, epoch, recipeId };
}

export function encodeCatalogCursor(cursor: CatalogCursor): string {
  if (!Number.isSafeInteger(cursor.epoch) || !Number.isSafeInteger(cursor.snapshotEpoch) ||
      cursor.epoch < 0 || cursor.snapshotEpoch < cursor.epoch ||
      (cursor.recipeId !== NIL_RECIPE_ID && !RECIPE_UUID.test(cursor.recipeId))) {
    throw new Error("invalid_catalog_cursor");
  }
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

/** An extra fetched row indicates whether more pages remain in this exact snapshot. */
export function catalogPage(
  rows: readonly CatalogChange[], limit: number, snapshotEpoch: number,
): { items: CatalogChange[]; next_cursor: string | null; snapshot_epoch: number } {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) throw new Error("invalid_page_size");
  const snapshot = safeCatalogEpoch(snapshotEpoch);
  const slice = rows.slice(0, limit);
  for (const row of slice) {
    if (!Number.isSafeInteger(row.epoch) || row.epoch < 1 || row.epoch > snapshot ||
        !RECIPE_UUID.test(row.recipe_id) ||
        !["upsert", "delete"].includes(row.action) ||
        (row.action === "upsert" && (!row.recipe_version_id || !RECIPE_UUID.test(row.recipe_version_id))) ||
        (row.action === "delete" && row.recipe_version_id !== null)) {
      throw new Error("invalid_catalog_change");
    }
  }
  const hasMore = rows.length > limit;
  const last = slice.at(-1);
  return {
    items: [...slice],
    next_cursor: hasMore && last ? encodeCatalogCursor({
      snapshotEpoch: snapshot, epoch: last.epoch, recipeId: last.recipe_id,
    }) : null,
    snapshot_epoch: snapshot,
  };
}

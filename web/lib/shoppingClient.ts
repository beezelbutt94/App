/**
 * Browser side of offline shopping: send queued ticks, keep the local snapshot honest.
 * Every function is safe to call when IndexedDB or the network is unavailable.
 */
import { currentOfflineLease, invalidateOfflineLease, pendingChecks, putOffline, settleChecks, type OutboxRecord, type OfflineLease } from "@/lib/offlineDb";
import { applyPending, batches } from "@/lib/shoppingSync";

export const SNAPSHOT_TTL_MS = 30 * 86400000;
/** A snapshot pull carries the whole plan; one every few minutes is plenty and keeps database egress low. */
export const SNAPSHOT_MIN_INTERVAL_MS = 5 * 60000;

export type FlushResult = { sent: number; left: number; signedOut: boolean };

const flushing = new Map<string, Promise<FlushResult>>();

/** Send every queued tick. Concurrent callers share one run; ticks made meanwhile stay queued for the next. */
export function flushChecks(userId: string, fetcher: typeof fetch = fetch): Promise<FlushResult> {
  let pending = flushing.get(userId);
  if (!pending) { pending = run(userId, fetcher).finally(() => { flushing.delete(userId); }); flushing.set(userId, pending); }
  return pending;
}

async function run(userId: string, fetcher: typeof fetch): Promise<FlushResult> {
  let pending: OutboxRecord[];
  try { pending = await pendingChecks(userId); } catch { return { sent: 0, left: 0, signedOut: false }; }
  let sent = 0;
  for (const batch of batches(pending)) {
    const lease = await currentOfflineLease(userId).catch(() => null);
    if (!lease || batch.some(row => row.generation !== lease.generation))
      return { sent, left: 0, signedOut: true };
    let response: Response;
    try {
      response = await fetcher("/app/api/grocery-check", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ expectedUser: userId, changes: batch.map(({ id, checked }) => ({ id, checked })) }),
      });
    } catch { break; } // offline again: keep the rest queued
    if (response.status === 401 || response.status === 409) {
      await invalidateOfflineLease(lease).catch(() => undefined);
      return { sent, left: 0, signedOut: true };
    }
    // 200: applied, or the row is gone / not ours (a retry cannot fix either). 400: this payload can never succeed.
    if (response.ok || response.status === 400) {
      await settleChecks(batch).catch(() => undefined);
      sent += batch.length;
      continue;
    }
    break; // 403/429/5xx: try again on the next trigger
  }
  return { sent, left: pending.length - sent, signedOut: false };
}

export type SnapshotMenu = { id: string; safety_check_passed: boolean; status?: string };

/** Save the menu and its list for offline use; unsent local ticks are kept on top of the server's list. */
export async function saveSnapshot(
  lease: OfflineLease, menu: SnapshotMenu, groceries: readonly { id: string; checked: boolean }[],
  stores: Record<string, string> = {},
): Promise<void> {
  const userId = lease.userId;
  const expiresAt = Date.now() + SNAPSHOT_TTL_MS;
  const pending = await pendingChecks(userId).catch(() => [] as OutboxRecord[]);
  const list = applyPending(groceries, pending.filter((p) => p.menuId === menu.id));
  await putOffline("menus", { id: menu.id, userId, version: 1, expiresAt, payload: menu }, lease);
  await putOffline("groceries", { id: menu.id, userId, version: 1, expiresAt, payload: list }, lease);
  await putOffline("meta", { id: "current", userId, version: 1, expiresAt,
    payload: { menuId: menu.id, stores, savedAt: Date.now() } }, lease);
}

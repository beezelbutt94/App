/**
 * Browser side of offline shopping: send queued ticks, keep the local snapshot honest.
 * Every function is safe to call when IndexedDB or the network is unavailable.
 */
import { pendingChecks, putOffline, settleChecks, type OutboxRecord } from "@/lib/offlineDb";
import { applyPending, batches } from "@/lib/shoppingSync";

export const SNAPSHOT_TTL_MS = 30 * 86400000;
/** A snapshot pull carries the whole plan; one every few minutes is plenty and keeps database egress low. */
export const SNAPSHOT_MIN_INTERVAL_MS = 5 * 60000;

export type FlushResult = { sent: number; left: number; signedOut: boolean };

const flushing = new Map<string, Promise<FlushResult>>();

/** Send every queued tick. Concurrent callers share one run; ticks made meanwhile stay queued for the next. */
export function flushChecks(userId: string, fetcher: typeof fetch = fetch): Promise<FlushResult> {
  const existing = flushing.get(userId);
  if (existing) return existing;
  const task = run(userId, fetcher).finally(() => { flushing.delete(userId); });
  flushing.set(userId, task);
  return task;
}

async function run(userId: string, fetcher: typeof fetch): Promise<FlushResult> {
  let pending: OutboxRecord[];
  try { pending = await pendingChecks(userId); } catch { return { sent: 0, left: 0, signedOut: false }; }
  let sent = 0;
  for (const batch of batches(pending)) {
    let response: Response;
    try {
      response = await fetcher("/app/api/grocery-check", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "x-koshiyam-user": userId },
        body: JSON.stringify({ changes: batch.map(({ id, checked }) => ({ id, checked })) }),
      });
    } catch { break; } // offline again: keep the rest queued
    if (response.status === 401) return { sent, left: pending.length - sent, signedOut: true };
    if (!response.ok) break;
    try {
      const result: unknown = await response.json();
      if (!result || typeof result !== "object" || !("updated" in result) || !Array.isArray(result.updated)) break;
      const ids = new Set(result.updated);
      const acknowledged = batch.filter(item => ids.has(item.id));
      if (acknowledged.length > 0) {
        await settleChecks(acknowledged);
        sent += acknowledged.length;
      }
    } catch {
      console.warn("Shopping changes could not be confirmed");
      break;
    }
  }
  return { sent, left: pending.length - sent, signedOut: false };
}

export type SnapshotMenu = { id: string; safety_check_passed: boolean; status?: string };

/** Save the menu and its list for offline use; unsent local ticks are kept on top of the server's list. */
export async function saveSnapshot(
  userId: string, menu: SnapshotMenu, groceries: readonly { id: string; checked: boolean }[],
  stores: Record<string, string> = {},
): Promise<void> {
  const expiresAt = Date.now() + SNAPSHOT_TTL_MS;
  const pending = await pendingChecks(userId).catch(() => [] as OutboxRecord[]);
  const list = applyPending(groceries, pending.filter((p) => p.menuId === menu.id));
  await putOffline("menus", { id: menu.id, userId, version: 1, expiresAt, payload: menu });
  await putOffline("groceries", { id: menu.id, userId, version: 1, expiresAt, payload: list });
  await putOffline("meta", { id: "current", userId, version: 1, expiresAt,
    payload: { menuId: menu.id, stores, savedAt: Date.now() } });
}

import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activateOfflineUser, currentOfflineLease, OFFLINE_DB_NAME, openOfflineDb, pendingChecks,
  purgeOfflineCache, queueCheck, settleChecks } from "../lib/offlineDb";
import { flushChecks } from "../lib/shoppingClient";

const owner = "00f1ee64-19ea-4cea-a339-e88e545ff9ae";
const other = "fae2bd15-817b-4706-8d49-4ad7b0b854ff";
const change = { userId: owner, menuId: "53d65f34-e3c5-44e9-b657-a17380dd353d",
  id: "3a97db26-f9f3-43ad-9088-c29c78629e35", checked: false, at: 1760899888888 };

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.stubGlobal("BroadcastChannel", undefined);
});
afterEach(() => vi.unstubAllGlobals());

function legacy(version: number, rows: object[]) {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(OFFLINE_DB_NAME, version);
    req.onupgradeneeded = () => {
      const db = req.result;
      const outbox = db.createObjectStore("outbox", { keyPath: "id" });
      outbox.createIndex("userId", "userId");
      for (const row of rows) outbox.put(row);
      db.createObjectStore("meta", { keyPath: "id" }).put({ id: "current", userId: owner, payload: "old snapshot" });
      if (version === 3) db.createObjectStore("keys", { keyPath: "userId" }).put({ userId: owner, key: "legacy key" });
    };
    req.onsuccess = () => { req.result.close(); resolve(); };
    req.onerror = () => reject(req.error);
  });
}

async function stored(store: string) {
  const db = await openOfflineDb();
  try {
    return await new Promise<unknown[]>((resolve, reject) => {
      const r = db.transaction(store).objectStore(store).getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally { db.close(); }
}

describe("upgrading a device with pending purchases", () => {
  it.each([2, 3])("keeps only minimal v%s ticks, inaccessible until their own session resumes", async version => {
    await legacy(version, [{ ...change, payload: "private health details" }]);
    const fetcher = vi.fn().mockResolvedValue(Response.json({ updated: [change.id] }));
    expect(await currentOfflineLease()).toBeNull();
    expect(await pendingChecks(owner)).toEqual([]);
    await flushChecks(owner, fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await stored("meta")).toEqual([]);
    expect(await stored("keys")).toEqual([]);
    expect(await stored("outbox")).toEqual([{ ...change, generation: expect.any(String) }]);

    const [a, b] = await Promise.all([activateOfflineUser(owner, "s"), activateOfflineUser(owner, "s")]);
    expect(a).toEqual(b);
    expect(await pendingChecks(owner)).toEqual([{ ...change, generation: a.generation }]);
    expect(await pendingChecks(other)).toEqual([]);
    await settleChecks([change]); // a late pre-upgrade response cannot erase the claimed tick
    expect(await flushChecks(owner, fetcher)).toMatchObject({ sent: 1, left: 0 });
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({
      expectedUser: owner, changes: [{ id: change.id, checked: false }],
    });
    expect(await stored("outbox")).toEqual([]);
  });

  it("rejects malformed fields without losing valid changes in the same queue", async () => {
    const malformed = [
      { id: "non-uuid" }, { menuId: "private text" }, { userId: "" }, { at: NaN },
      { checked: 1 }, { at: Number.MAX_SAFE_INTEGER }, { generation: "previous-session" },
    ].map(fields => ({ ...change, id: crypto.randomUUID(), ...fields }));
    await legacy(3, [change, ...malformed]);
    expect(await stored("outbox")).toHaveLength(1);
    await activateOfflineUser(owner, "s");
    const claimed = await pendingChecks(owner);
    await queueCheck({ ...change, checked: true });
    await settleChecks(claimed);
    expect(await pendingChecks(owner)).toMatchObject([{ checked: true, at: change.at + 1 }]);
  });

  it("a different first login clears other accounts' changes, even on a mixed legacy device", async () => {
    const theirChange = { ...change, userId: other, id: crypto.randomUUID() };
    await legacy(3, [change, theirChange]);
    const b = await activateOfflineUser(other, "b");
    expect(await stored("outbox")).toEqual([{ ...theirChange, generation: b.generation }]);
    expect(await pendingChecks(owner)).toEqual([]);
    await activateOfflineUser(owner, "a");
    expect(await stored("outbox")).toEqual([]);
  });

  it.each([false, true])("logout permanently clears legacy changes (already activated = %s)", async activate => {
    await legacy(3, [change]);
    if (activate) await activateOfflineUser(owner, "old-session");
    await purgeOfflineCache("old-session");
    await expect(activateOfflineUser(owner, "old-session")).rejects.toThrow("ended");
    await activateOfflineUser(owner, "new-session");
    expect(await pendingChecks(owner)).toEqual([]);
    expect(await stored("outbox")).toEqual([]);
  });
});

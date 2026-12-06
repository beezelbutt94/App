import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activateOfflineUser, currentOfflineLease, LIFECYCLE, OFFLINE_DB_NAME, openOfflineDb, pendingChecks, purgeOfflineCache, putOffline, queueCheck, readOffline, settleChecks } from "../lib/offlineDb";
import { saveSnapshot, flushChecks } from "../lib/shoppingClient";

beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); vi.stubGlobal("IDBKeyRange", IDBKeyRange); vi.stubGlobal("BroadcastChannel", undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const record = (userId = "a") => ({ id: "menu", userId, version: 1, expiresAt: Date.now() + 60000, payload: { private: "allergy details" } });
async function stored(store: string, id: string) {
  const db = await openOfflineDb();
  try { return await new Promise<unknown>((resolve, reject) => { const req = db.transaction(store).objectStore(store).get(id); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
  finally { db.close(); }
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }

describe("offline persistence lifecycle (in-memory IndexedDB and real Web Crypto)", () => {
  it("does not leave an abandoned connection open after an initially blocked upgrade", async () => {
    const old=await new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open(OFFLINE_DB_NAME,3);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    await expect(openOfflineDb()).rejects.toThrow("blocked");old.close();
    await new Promise<void>((resolve,reject)=>{const req=indexedDB.deleteDatabase(OFFLINE_DB_NAME);req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error);});
  });
  it("seals authorized records and refuses a different account", async () => {
    const lease = await activateOfflineUser("a", "session-a");
    await putOffline("menus", record(), lease);
    expect((await readOffline("menus", "menu", "a"))?.payload).toEqual(record().payload);
    expect(await readOffline("menus", "menu", "b")).toBeNull();
    expect(await stored("menus", "menu")).not.toHaveProperty("payload");
    await expect(putOffline("menus", record("b"), lease)).rejects.toThrow("Cross-account");
  });
  it("switching to an account without a menu immediately clears the previous snapshot/key", async () => {
    const lease = await activateOfflineUser("a", "session-a");
    await saveSnapshot(lease, { id: "menu", safety_check_passed: true }, []);
    await activateOfflineUser("b", "session-b");
    expect(await stored("meta", "current")).toBeUndefined();
    expect(await stored("keys", "a")).toBeUndefined();
    expect(await readOffline("menus", "menu", "a")).toBeNull();
    await expect(putOffline("menus", record(), lease)).rejects.toThrow();
  });
  it("logout prevents a delayed encryption result from restoring data", async () => {
    const lease = await activateOfflineUser("a", "session-a");
    await putOffline("menus", record(), lease);
    const entered = deferred<void>(), release = deferred<void>();
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "encrypt").mockImplementation(async (...args) => { entered.resolve(); await release.promise; return encrypt(...args); });
    const delayed = putOffline("menus", record(), lease);
    const rejected = expect(delayed).rejects.toThrow();
    await entered.promise; await purgeOfflineCache(); release.resolve(); await rejected;
    expect(await stored("menus", "menu")).toBeUndefined();
    expect(await stored("keys", "a")).toBeUndefined();
    expect(await currentOfflineLease("a")).toBeNull();
  });
  it("logout also blocks a delayed first key creation", async () => {
    const lease = await activateOfflineUser("a", "session-a");
    const entered = deferred<void>(), release = deferred<void>();
    const generate = crypto.subtle.generateKey.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "generateKey").mockImplementation((...args: Parameters<typeof crypto.subtle.generateKey>) => {
      entered.resolve(); return release.promise.then(() => generate(...args));
    });
    const delayed = putOffline("menus", record(), lease), rejected = expect(delayed).rejects.toThrow();
    await entered.promise; await purgeOfflineCache(); release.resolve(); await rejected;
    expect(await stored("keys", "a")).toBeUndefined();
  });
  it("a stale mounted session cannot reactivate after logout; a new sign-in can", async () => {
    await activateOfflineUser("a", "session-a"); await purgeOfflineCache();
    await expect(activateOfflineUser("a", "session-a")).rejects.toThrow("ended");
    const next = await activateOfflineUser("a", "session-new");
    await putOffline("menus", record(), next);
    expect(await readOffline("menus", "menu", "a")).not.toBeNull();
    await expect(activateOfflineUser("a", "session-a")).rejects.toThrow("ended");
  });
  it("two tabs using the same session share its lease and key", async () => {
    const [one, two] = await Promise.all([activateOfflineUser("a", "session-a"), activateOfflineUser("a", "session-a")]);
    expect(one).toEqual(two);
    await Promise.all([putOffline("menus", record(), one), putOffline("recipes", record(), two)]);
    expect(await readOffline("menus", "menu", "a")).not.toBeNull();
    expect(await readOffline("recipes", "menu", "a")).not.toBeNull();
  });
  it("an old acknowledgement cannot remove a new session's tick with the same item/time", async () => {
    await activateOfflineUser("a", "session-a");
    const tick = { id: "item", menuId: "menu", userId: "a", checked: true, at: 42 };
    await queueCheck(tick); const old = await pendingChecks("a");
    await purgeOfflineCache(); await activateOfflineUser("a", "session-new"); await queueCheck(tick);
    await settleChecks(old);
    expect(await pendingChecks("a")).toHaveLength(1);
  });
  it("independent accounts do not share an in-flight flush result", async () => {
    const release = deferred<Response>(); const fetcher = vi.fn().mockReturnValue(release.promise);
    await activateOfflineUser("a", "session-a"); await queueCheck({ id: "item", menuId: "menu", userId: "a", checked: true, at: 1 });
    const one = flushChecks("a", fetcher); await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    const two = flushChecks("b", fetcher); expect(two).not.toBe(one);
    expect(await two).toEqual({ sent: 0, left: 0, signedOut: false });
    release.resolve(Response.json({ ok: true })); await one;
  });
  it("purge leaves only non-secret revocation metadata, no account key", async () => {
    await activateOfflineUser("a", "session-a"); await purgeOfflineCache("additional-session");
    expect(await stored("keys", "a")).toBeUndefined();
    const state=await stored("keys", LIFECYCLE) as {active:unknown;revoked:string[]};
    expect(state.active).toBeNull();expect(state.revoked).toHaveLength(2);
    expect(state.revoked.every(id=>/^[a-f0-9]{64}$/.test(id))).toBe(true);
    expect(JSON.stringify(state)).not.toContain("session-a");
    await expect(activateOfflineUser("a", "additional-session")).rejects.toThrow();
  });
});

it.each([401, 409])("invalidates a rejected queue, keys and snapshot on %s", async (status) => {
  const lease = await activateOfflineUser("a", "session-a");
  await putOffline("menus", record(), lease);
  await queueCheck({ id: "item", menuId: "menu", userId: "a", checked: true, at: 1 });
  const result = await flushChecks("a", async () => new Response(null, {status}));
  expect(result.signedOut).toBe(true);
  expect(await stored("keys", "a")).toBeUndefined();
  expect(await pendingChecks("a")).toEqual([]);
  expect(await readOffline("menus", "menu", "a")).toBeNull();
  await expect(activateOfflineUser("a", "session-a")).rejects.toThrow("ended");
});

it("does not let a late authentication failure erase the next session", async () => {
  const release = deferred<Response>(), fetcher = vi.fn().mockReturnValue(release.promise);
  await activateOfflineUser("a", "old");
  await queueCheck({ id: "item", menuId: "menu", userId: "a", checked: true, at: 1 });
  const run = flushChecks("a", fetcher);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  const current = await activateOfflineUser("a", "new");
  await putOffline("menus", record(), current);
  release.resolve(new Response(null, {status: 401}));
  await run;
  expect(await currentOfflineLease("a")).toEqual(current);
  expect(await readOffline("menus", "menu", "a")).not.toBeNull();
});

it("rejects a late first activation after logout even without a previous device key", async () => {
  await purgeOfflineCache();
  await expect(activateOfflineUser("a","session-a",null)).rejects.toThrow("changed");
  expect(await currentOfflineLease()).toBeNull();
});

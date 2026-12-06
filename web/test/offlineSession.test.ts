import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createBrowserClient: () => ({ auth: { getSession: m.session } }) }));
import { offlineSessionLease, clearPrivateOfflineSession } from "../lib/offlineSession";
import { activateOfflineUser, currentOfflineLease, putOffline, readOffline } from "../lib/offlineDb";
const sid = "11111111-1111-4111-8111-111111111111";
const jwt = (claims: object) => `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory()); vi.stubGlobal("IDBKeyRange", IDBKeyRange); vi.stubGlobal("BroadcastChannel", undefined);
  m.session.mockReset().mockResolvedValue({ data: { session: { user: { id: "b" }, access_token: jwt({ session_id: sid, exp: Date.now() / 1000 + 60 }) } } });
});
afterEach(() => { vi.unstubAllGlobals(); });
describe("authenticated foreground offline bootstrap", () => {
  it("clears A if the new account cannot refresh authentication", async () => {
    const a = await activateOfflineUser("a", "session-a");
    await putOffline("menus", { id: "m", userId: "a", version: 1, expiresAt: Date.now() + 60000, payload: { private: true } }, a);
    m.session.mockRejectedValue(new Error("offline"));
    await expect(offlineSessionLease("b", () => true)).rejects.toThrow("offline");
    expect(await readOffline("menus", "m", "a")).toBeNull();
    expect(await currentOfflineLease("a")).toBeNull();
  });
  it("binds the cache lease to the current authenticated account/session, without storing the token", async () => {
    expect(await offlineSessionLease("b", () => true)).toMatchObject({ userId: "b", sessionId: sid });
  });
  it("ignores a cancelled mount or mismatched cached session", async () => {
    expect(await offlineSessionLease("a", () => false)).toBeNull();
    expect(m.session).not.toHaveBeenCalled();
    expect(await offlineSessionLease("a", () => true)).toBeNull();
    expect(await currentOfflineLease("a")).toBeNull();
  });
  it("logout revokes the cached identity even before its first snapshot activation", async () => {
    await clearPrivateOfflineSession();
    await expect(activateOfflineUser("b", sid)).rejects.toThrow("ended");
  });
});

it("does not wipe a new user's lease when an old page remounts", async () => {
  const current = await activateOfflineUser("b", sid);
  expect(await offlineSessionLease("a", () => true)).toBeNull();
  expect(await currentOfflineLease("b")).toEqual(current);
});

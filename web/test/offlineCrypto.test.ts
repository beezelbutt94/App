import { describe, expect, it } from "vitest";
import { generateOfflineKey, open, recordContext, seal } from "../lib/offlineCrypto";

const menu = { id: "m1", plan: { days: [{ day: 0 }] }, note: "Алергия: мляко" };

describe("encryption of data kept on the device", () => {
  it("round-trips a record and leaves no readable text in what is stored", async () => {
    const key = await generateOfflineKey();
    const context = recordContext("menus", "m1", "user-a");
    const sealed = await seal(key, context, menu);
    expect(await open(key, context, sealed)).toEqual(menu);
    const stored = new TextDecoder("utf-8", { fatal: false }).decode(sealed.data);
    expect(stored).not.toContain("Алергия");
    expect(stored).not.toContain("plan");
  });
  it("the key can be used but never read out", async () => {
    const key = await generateOfflineKey();
    expect(key.extractable).toBe(false);
    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });
  it("uses a fresh nonce for every write", async () => {
    const key = await generateOfflineKey();
    const context = recordContext("menus", "m1", "user-a");
    const [a, b] = await Promise.all([seal(key, context, menu), seal(key, context, menu)]);
    expect(Buffer.from(a.iv).equals(Buffer.from(b.iv))).toBe(false);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(false);
  });
  it("refuses another account's key, a record moved elsewhere, and any altered byte", async () => {
    const key = await generateOfflineKey(), other = await generateOfflineKey();
    const context = recordContext("groceries", "m1", "user-a");
    const sealed = await seal(key, context, [{ id: "i1", checked: false }]);
    await expect(open(other, context, sealed)).rejects.toThrow();
    await expect(open(key, recordContext("groceries", "m2", "user-a"), sealed)).rejects.toThrow();
    await expect(open(key, recordContext("groceries", "m1", "user-b"), sealed)).rejects.toThrow();
    await expect(open(key, recordContext("menus", "m1", "user-a"), sealed)).rejects.toThrow();
    const tampered = new Uint8Array(sealed.data.slice(0)); tampered[0]! ^= 1;
    await expect(open(key, context, { iv: sealed.iv, data: tampered.buffer })).rejects.toThrow();
  });
});

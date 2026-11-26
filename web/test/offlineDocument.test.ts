import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activateOfflineUser, pendingChecks, purgeOfflineCache, readOffline } from "../lib/offlineDb";
import { saveSnapshot } from "../lib/shoppingClient";

// This is execution of the shipped script with small DOM boundary doubles, not browser acceptance.
class Element {
  children: Element[] = []; textContent = ""; checked = false; disabled = false;
  events = new Map<string, () => Promise<void>>();
  constructor(public tag: string) {}
  append(child: Element) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  addEventListener(name: string, callback: () => Promise<void>) { this.events.set(name, callback); }
}
beforeEach(() => { vi.stubGlobal("indexedDB", new IDBFactory()); vi.stubGlobal("IDBKeyRange", IDBKeyRange); vi.stubGlobal("BroadcastChannel", undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function render() {
  const nodes = new Map(["net", "back", "content"].map(id => [id, new Element(id)]));
  const document = { getElementById: (id: string) => nodes.get(id), createElement: (tag: string) => new Element(tag) };
  const source = readFileSync("public/offline.html", "utf8").split("<script>")[1]!.split("</script>")[0]!;
  await runInNewContext(source, { document, indexedDB, IDBKeyRange, crypto, window: { crypto, addEventListener() {} },
    navigator: { onLine: false }, TextEncoder, TextDecoder, Uint8Array, Intl, Date, BroadcastChannel: undefined });
  function descendants(node: Element): Element[] { return [node, ...node.children.flatMap(descendants)]; }
  return { nodes: descendants(nodes.get("content")!), root: nodes.get("content")! };
}
async function seed() {
  const lease = await activateOfflineUser("a", "session-a");
  await saveSnapshot(lease, { id: "menu", start_date: "2026-11-26", safety_check_passed: true, plan: { days: [], recipes: [] } } as Parameters<typeof saveSnapshot>[1],
    [{ id: "item", display_name: "Apples", checked: false, quantity_needed: 1, unit: "kg", packs: 1, category: "produce" } as { id: string; checked: boolean }]);
}
describe("shipped offline document lease enforcement", () => {
  it("decrypts the authorized snapshot and persists a tick under its current generation", async () => {
    await seed(); const page = await render();
    expect(page.nodes.some(node => node.textContent === "Apples")).toBe(true);
    const box = page.nodes.find(node => node.tag === "input")!; expect(box).toBeDefined();
    box.checked = true; await box.events.get("change")!();
    expect(await pendingChecks("a")).toMatchObject([{ id: "item", checked: true }]);
    expect((await readOffline("groceries", "menu", "a"))?.payload).toMatchObject([{ id: "item", checked: true }]);
  });
  it("an already-open offline page cannot restore records or queued changes after logout", async () => {
    await seed(); const page = await render(); const box = page.nodes.find(node => node.tag === "input")!;
    await purgeOfflineCache(); box.checked = true; await box.events.get("change")!();
    expect(box.checked).toBe(false);
    expect(await pendingChecks("a")).toEqual([]);
    expect(await readOffline("groceries", "menu", "a")).toBeNull();
  });
});

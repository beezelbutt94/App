import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { OFFLINE_DB_NAME } from "../lib/offlineDb";
import { AISLES } from "../lib/shoppingSync";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("offline shopping shell", () => {
  const offline = read("public/offline.html");
  const worker = read("public/sw.js");

  it("offline page reads the same database and aisle order as the app", () => {
    expect(offline).toContain(`const DB="${OFFLINE_DB_NAME}"`);
    for (const aisle of AISLES) expect(offline).toContain(`["${aisle.code}","${aisle.label}"]`);
    // Opens at the app's version: a pinned version would fail after every schema upgrade.
    expect(offline).toContain("indexedDB.open(DB)");
    expect(offline).not.toMatch(/indexedDB\.open\(DB,\s*\d/);
  });
  it("offline page renders cached data as text only and queues ticks with the list in one transaction", () => {
    expect(offline).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write|eval\(/);
    expect(offline).toContain('db.transaction(["groceries","outbox","keys"],"readwrite")');
  });
  it("offline page decrypts with the account's device key and the same record binding as the app", () => {
    expect(offline).toContain('store+"|"+id+"|"+userId');
    expect(offline).toContain('name:"AES-GCM"');
    expect(offline).not.toMatch(/exportKey|localStorage|sessionStorage/);
    const db = read("lib/offlineDb.ts");
    expect(db).not.toMatch(/payload:\s*record\.payload|put\(record\)/); // nothing personal is stored unsealed
    expect(read("lib/offlineCrypto.ts")).toContain("generateKey(KEY_ALGORITHM, false,"); // non-extractable
  });
  it("service worker never caches signed-in pages or API responses", () => {
    expect(worker).toContain('caches.match("/offline.html")');
    expect(worker).toContain('u.pathname.startsWith("/_next/static/")');
    expect(worker).not.toMatch(/cache\.put\(r,[^)]*\)[^}]*navigate/);
    expect(worker).not.toContain("/app/api");
  });
  it("shopping route is offline-first and still scoped by the signed-in session", () => {
    const page = read("app/(bg)/app/shopping/page.tsx");
    expect(page).toContain("ShoppingMode");
    expect(page).toContain("OfflineSync");
    expect(page).toContain('redirect("/app/login")');
    expect(page).not.toContain("service_role");
    const mode = read("components/ShoppingMode.tsx");
    expect(mode.indexOf("queueCheck(")).toBeGreaterThan(-1);
    expect(mode.indexOf("queueCheck(")).toBeLessThan(mode.indexOf("void sync();\n    } catch"));
  });
  it("workspace navigation opens the real menus and shopping routes on desktop and mobile", () => {
    // Mobile bottom navigation lives in AppShell, the desktop side menu in AppNav.
    const shell = read("components/AppShell.tsx") + read("components/AppNav.tsx");
    expect(shell.match(/"\/app\/shopping"/g)).toHaveLength(2);
    expect(shell.match(/"\/app\/menus"/g)).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { OFFLINE_DB_NAME } from "../lib/offlineDb";
import { AISLES } from "../lib/shoppingSync";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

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
    expect(offline).toContain('db.transaction(["groceries","outbox"],"readwrite")');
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
    const shell = read("components/AppShell.tsx");
    expect(shell.match(/"\/app\/shopping"/g)).toHaveLength(2);
    expect(shell.match(/"\/app\/menus"/g)).toHaveLength(2);
  });
});

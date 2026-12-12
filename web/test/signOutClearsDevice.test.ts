import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const signOut = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { signOut } }) }));
const { POST } = await import("../app/(bg)/app/sign-out/route");

const SITE = "https://koshiyam.app";
const signOutRequest = (headers: Record<string, string>) => POST(new NextRequest(`${SITE}/app/sign-out`, { method: "POST", headers }));

const ROOT = join(__dirname, "..");
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("signing out on a shared device", () => {
  it("tells the browser to drop this site's stored data, including the encrypted offline menu", async () => {
    signOut.mockClear();
    const response = await signOutRequest({ origin: SITE });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${SITE}/app/login`);
    expect(response.headers.get("clear-site-data")).toBe("\"storage\"");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("does nothing for another site's form: it cannot wipe a signed-in user's offline menu and unsent ticks", async () => {
    for (const headers of [{ origin: "https://attacker.example" }, { origin: "null" }, {}] as Record<string, string>[]) {
      signOut.mockClear();
      const response = await signOutRequest(headers);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(`${SITE}/app/login`);
      expect(response.headers.get("clear-site-data")).toBeNull();
      expect(signOut).not.toHaveBeenCalled();
    }
  });

  it("goes through the button that clears the offline cache everywhere it is offered", () => {
    const raw = [...sources(join(ROOT, "app")), ...sources(join(ROOT, "components"))]
      .filter((file) => !file.endsWith("OfflineSignOut.tsx"))
      .filter((file) => /action=["{]?["']?\/app\/sign-out/.test(readFileSync(file, "utf8")));
    expect(raw.map((file) => file.slice(ROOT.length))).toEqual([]);
  });

  it("clears the offline cache after the account is deleted", () => {
    const settings = readFileSync(join(ROOT, "components", "AccountSettings.tsx"), "utf8");
    const deletion = settings.slice(settings.indexOf("data.deleted === true"));
    expect(deletion.indexOf("purgeOfflineCache()")).toBeGreaterThan(-1);
    expect(deletion.indexOf("purgeOfflineCache()")).toBeLessThan(deletion.indexOf("window.location.assign"));
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { serviceStatus } from "../lib/serviceStatus";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const nothing = { health: null, version: null, provider: null, openErrors: null, openTickets: null };

describe("the founder's service status", () => {
  it("reports what the endpoints answered", () => {
    expect(serviceStatus({
      health: { ok: true, ai: { providers: ["gateway"], gateway: "ready" }, planner: { mode: "library", library_recipes: 161, ingredients: 143 } },
      version: { latest_version_code: 14, latest_version_name: "1.4.0" },
      provider: { enabled: true },
      openErrors: 3, openTickets: 0,
    })).toEqual({ api: "online", recipes: "161", aiGateway: "ready", openErrors: "3", openTickets: "0", google: "enabled", apkVersion: "1.4.0" });
  });

  it("never reports health it did not see", () => {
    expect(serviceStatus(nothing)).toEqual({ api: "unverified", recipes: "unverified", aiGateway: "unverified",
      openErrors: "unverified", openTickets: "unverified", google: "unverified", apkVersion: "unverified" });
    // A malformed answer is not a healthy one either.
    const odd = serviceStatus({ health: { ok: "yes", ai: "ready", planner: { library_recipes: "many" } } as never,
      version: { latest_version_name: "<b>1.4</b>" }, provider: { enabled: "true" }, openErrors: Number.NaN, openTickets: -1 });
    expect(Object.values(odd).every((value) => value === "unverified")).toBe(true);
    expect(serviceStatus({ ...nothing, health: { ok: false }, provider: { enabled: false } })).toMatchObject({ api: "reports a problem", google: "disabled" });
  });

  it("is about the recipe service only: nothing about prices, shops or price collection", () => {
    for (const path of ["../lib/serviceStatus.ts", "../app/(admin)/admin/status/page.tsx", "../app/(admin)/admin/page.tsx",
      "../app/(admin)/admin/board/page.tsx", "../lib/board.ts"]) {
      const code = read(path).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").replace(/store_data: "[^"]*"/, "");
      expect(code, path).not.toMatch(/price|scraper|quarantin|brochure|store_request|stores_by_chain|catalog|costing|basket/i);
    }
    const dashboard = read("../lib/dashboard.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(dashboard).not.toMatch(/scraper|quarantin|resolve_store_request|stores_by_chain|StoreRequest|glitches/i);
  });

  it("only takes videos in the media library form", () => {
    const form = read("../app/(admin)/admin/media/page.tsx");
    expect(form).not.toMatch(/brochure|Брошур|брошур/);
    const action = read("../app/(admin)/admin/media/actions.ts");
    expect(action).toContain('const kind = "video";');
    expect(action).not.toContain('form,"kind"');
  });
});

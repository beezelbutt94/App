import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import robots from "../app/robots";
import sitemap from "../app/sitemap";

describe("public site discovery and brand", () => {
  it("blocks anonymous crawlers from every private web/admin/API route", () => {
    const rules = robots().rules;
    const root = Array.isArray(rules) ? rules[0] : rules;
    expect(root?.userAgent).toBe("*");
    const blocked = root?.disallow;
    const paths = Array.isArray(blocked) ? blocked : blocked ? [blocked] : [];
    expect(paths).toEqual(expect.arrayContaining([
      "/app", "/app/", "/en/app", "/en/app/", "/admin", "/api", "/api/",
    ]));
    expect(robots().sitemap).toBe("https://koshiyam.app/sitemap.xml");
  });
  it("lists real public Bulgarian, English and editorial routes with no private URLs", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    const urls = (await sitemap()).map((entry) => entry.url);
    vi.unstubAllGlobals();
    for (const route of ["/", "/en", "/blog", "/en/blog", "/download", "/guides", "/en/guides", "/guides/sedmichno-menyu-za-semeystvo", "/en/guides/weekly-meal-plan-for-four", "/forum", "/media",
                          "/privacy", "/en/privacy", "/terms", "/en/terms"]) {
      expect(urls).toContain("https://koshiyam.app" + route);
    }
    expect(urls.filter(url => new URL(url).searchParams.has("section"))).toEqual([]);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.every((url) => url.startsWith("https://koshiyam.app/"))).toBe(true);
    expect(urls.some((url) => /\/(app|api|admin)(\/|$)/.test(new URL(url).pathname))).toBe(false);
    // The brochure pages were removed with the recipe-only change; the old addresses only redirect home.
    expect(urls.some((url) => /broshuri|brochures/.test(url))).toBe(false);
    expect(urls).toContain("https://koshiyam.app/blog/kak-da-razpoznaem-presni-yaitsa");
    expect(urls).toContain("https://koshiyam.app/en/blog/how-to-tell-if-eggs-are-fresh");
  });
  it("serves a branded SVG icon instead of the legacy 404 favicon", () => {
    const svg = readFileSync(resolve(process.cwd(), "app/icon.svg"), "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain("Ко Ши Ям?");
  });
});

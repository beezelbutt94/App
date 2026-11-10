import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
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
  it("lists real public Bulgarian, English and editorial routes with no private URLs", () => {
    const urls = sitemap().map((entry) => entry.url);
    for (const route of ["/", "/en", "/blog", "/guides", "/forum", "/media",
                          "/privacy", "/en/privacy", "/terms", "/en/terms"]) {
      expect(urls).toContain("https://koshiyam.app" + route);
    }
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.every((url) => url.startsWith("https://koshiyam.app/"))).toBe(true);
    expect(urls.some((url) => /\/(app|api|admin)(\/|$)/.test(new URL(url).pathname))).toBe(false);
  });
  it("serves a branded SVG icon instead of the legacy 404 favicon", () => {
    const svg = readFileSync(resolve(process.cwd(), "app/icon.svg"), "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain("Ко Ши Ям?");
  });
});

import { describe, expect, it } from "vitest";
import robots from "../app/robots";
import sitemap from "../app/sitemap";

describe("Public site discovery metadata", () => {
  it("keeps private application and backend endpoints out of crawler discovery", () => {
    const rules = robots().rules;
    const root = Array.isArray(rules) ? rules[0] : rules;
    expect(root?.userAgent).toBe("*");
    const blocked = root?.disallow;
    const paths = Array.isArray(blocked) ? blocked : blocked ? [blocked] : [];
    expect(paths).toEqual(expect.arrayContaining(["/app", "/app/", "/api", "/api/"]));
  });

  it("publishes a canonical sitemap reference", () => {
    expect(robots().sitemap).toBe("https://koshiyam.app/sitemap.xml");
  });

  it("lists only absolute public Bulgarian and English routes", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain("https://koshiyam.app/");
    expect(urls).toContain("https://koshiyam.app/en");
    expect(urls).toContain("https://koshiyam.app/privacy");
    expect(urls).toContain("https://koshiyam.app/en/privacy");
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.every((url) => url.startsWith("https://koshiyam.app/"))).toBe(true);
    expect(urls.some((url) => /\/(app|api|admin)(\/|$)/.test(new URL(url).pathname))).toBe(false);
  });
});

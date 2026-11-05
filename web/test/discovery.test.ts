import { describe, expect, it } from "vitest";
import sitemap from "../app/sitemap";
import robots from "../app/robots";
import { LEGAL_DOCS } from "../lib/legal";

describe("public discovery and privacy boundaries", () => {
  it("indexes BG and EN marketing and all legal documents, but no private app pages", () => {
    const urls = sitemap().map(entry => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain("https://koshiyam.app/");
    expect(urls).toContain("https://koshiyam.app/en");
    for (const slug of Object.keys(LEGAL_DOCS)) {
      expect(urls).toContain(`https://koshiyam.app/${slug}`);
      expect(urls).toContain(`https://koshiyam.app/en/${slug}`);
    }
    expect(urls.every(url => !/\/(app|admin|api)(\/|$)/.test(new URL(url).pathname))).toBe(true);
  });

  it("excludes authenticated routes from crawler discovery", () => {
    const config = robots();
    expect(config.sitemap).toBe("https://koshiyam.app/sitemap.xml");
    const rule = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rule?.disallow).toEqual(expect.arrayContaining(["/app", "/app/", "/api/", "/admin/"]));
  });
});

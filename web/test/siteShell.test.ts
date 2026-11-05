import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteShell } from "../components/SiteShell";
import { LEGAL_DOCS } from "../lib/legal";

describe("public footer discoverability", () => {
  for (const lang of ["bg", "en"] as const) {
    it(`offers a visible legal section containing all published ${lang} policies`, () => {
      const html = renderToStaticMarkup(createElement(SiteShell, {
        lang,
        children: createElement("p", null, "Test content"),
      }));
      expect(html).toContain('id="legal-links"');
      expect(html).toContain(lang === "bg" ? "Правна информация" : "Legal information");
      expect(html).toContain("208456762");
      expect(html).toContain("ПЕШЕЦ ЕООД");
      for (const slug of Object.keys(LEGAL_DOCS)) {
        const expected = lang === "bg" ? `/${slug}` : `/en/${slug}`;
        expect(html).toContain(`href="${expected}"`);
      }
    });
  }
});

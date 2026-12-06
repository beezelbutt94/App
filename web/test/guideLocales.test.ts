import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BgGuides, { metadata as bgIndex } from "../app/(bg)/guides/page";
import EnGuides, { metadata as enIndex } from "../app/(en)/en/guides/page";
import BgFamily, { metadata as bgFamily } from "../app/(bg)/guides/sedmichno-menyu-za-semeystvo/page";
import EnFamily, { metadata as enFamily } from "../app/(en)/en/guides/weekly-meal-plan-for-four/page";
import { Landing } from "../components/Landing";

const bgGuide = "/guides/sedmichno-menyu-za-semeystvo";
const enGuide = "/en/guides/weekly-meal-plan-for-four";

describe("language-specific public guides", () => {
  it("uses reciprocal alternates and self-canonicals on both pairs", () => {
    for (const [bg, en, bgUrl, enUrl] of [
      [bgIndex, enIndex, "/guides", "/en/guides"],
      [bgFamily, enFamily, bgGuide, enGuide],
    ] as const) {
      expect(bg.alternates).toEqual({ canonical: bgUrl, languages: { bg: bgUrl, en: enUrl } });
      expect(en.alternates).toEqual({ canonical: enUrl, languages: { bg: bgUrl, en: enUrl } });
    }
  });

  it("renders all eight searchable cards and the meal-plan link before hydration", () => {
    for (const [Page, guide, firstTitle, searchLabel] of [
      [EnGuides, enGuide, "Plan meals for the whole family", "Search guides"],
      [BgGuides, bgGuide, "Планирай храненията за цялото семейство", "Търси в ръководствата"],
    ] as const) {
      const html = renderToStaticMarkup(createElement(Page));
      expect(html.match(/class="ks-guide-card"/g)).toHaveLength(8);
      expect(html).toContain(firstTitle);
      expect(html).toContain(searchLabel);
      expect(html).toContain(`href="${guide}"`);
    }
  });

  it("renders seven English dinners, the complete shopping list, and a working language switch", () => {
    const html = renderToStaticMarkup(createElement(EnFamily));
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) {
      expect(html).toContain(day);
    }
    for (const detail of ["1.7 kg potatoes", "530 g rice", "11 eggs", "400 g plain yogurt", "summer savory"]) {
      expect(html).toContain(detail);
    }
    for (const link of [bgGuide, "/en/brochures", "/en/guides", "#shopping-list"]) {
      expect(html).toContain(`href="${link}"`);
    }
    expect(renderToStaticMarkup(createElement(BgFamily))).toContain(`href="${enGuide}"`);
  });

  it("keeps English homepage guide and login links in English", () => {
    const html = renderToStaticMarkup(createElement(Landing, { lang: "en" }));
    for (const link of ["/en/guides", enGuide, "/en/app/login"]) expect(html).toContain(`href="${link}"`);
    expect(html).not.toContain('href="/guides"');
    expect(html).not.toContain('href="/app/login"');
  });
});

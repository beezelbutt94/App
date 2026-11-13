import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { renderLegal, findLegalPlaceholders } from "../lib/legal";
import { SiteShell } from "../components/SiteShell";

describe("PESHETS LTD registered operator legal disclosures", () => {
  for (const lang of ["bg", "en"] as const) {
    it(`names the same legal operator and UIC in ${lang} documents`, async () => {
      for (const slug of ["terms", "privacy", "eula"] as const) {
        const { html } = await renderLegal(lang, slug);
        expect(html).toContain("ПЕШЕЦ ЕООД");
        expect(html).toContain("208456762");
        expect(html).not.toContain("[NUMBER]");
        expect(html).not.toContain("[НОМЕР]");
      }
    });

    it(`includes verified registered office and flags unresolved contact information in ${lang}`, async () => {
      const { html, unresolvedFields } = await renderLegal(lang, "terms");
      expect(html).toContain(lang === "en" ? "Varna" : "Варна");
      expect(html).toContain("11");
      expect(html).toContain("36");
      expect(unresolvedFields).toContain(lang === "en" ? "[SUPPORT E-MAIL]" : "[ИМЕЙЛ ЗА ПОДДРЪЖКА]");
      expect(unresolvedFields).toContain(lang === "en" ? "[DATE OF LAUNCH]" : "[ДАТА НА СТАРТИРАНЕ]");
    });
  }

  it("does not mistake standard Markdown links for unverified legal fields", () => {
    expect(findLegalPlaceholders("See [Privacy Policy](/privacy).")).toEqual([]);
    expect(findLegalPlaceholders("[NUMBER] [NUMBER]")).toEqual(["[NUMBER]"]);
  });

  it("names the registered operator on the public footer", () => {
    const html = renderToStaticMarkup(createElement(SiteShell, {
      lang: "bg", children: createElement("p", null, "KoShiYam"),
    }));
    expect(html).toContain("ПЕШЕЦ ЕООД");
    expect(html).toContain("208456762");
  });
});

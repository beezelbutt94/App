import { describe, expect, it } from "vitest";
import { renderLegal } from "../lib/legal";

describe("registered KoShiYam operator disclosure", () => {
  for (const lang of ["bg", "en"] as const) {
    it(`names the registered company with UIC on ${lang} terms, privacy and licence pages`, async () => {
      for (const slug of ["terms", "privacy", "eula"] as const) {
        const { html } = await renderLegal(lang, slug);
        expect(html).toContain("208456762");
        expect(html).toContain("ПЕШЕЦ ЕООД");
        expect(html).not.toContain("[NUMBER]");
        expect(html).not.toContain("[НОМЕР]");
      }
    });

    it(`discloses the registered seat without inventing a support contact on ${lang} terms`, async () => {
      const { html, unresolvedFields } = await renderLegal(lang, "terms");
      expect(html).toContain("Варна");
      expect(html).toContain("11");
      expect(html).toContain("36");
      expect(unresolvedFields).toContain(lang === "bg" ? "[ИМЕЙЛ ЗА ПОДДРЪЖКА]" : "[SUPPORT E-MAIL]");
      expect(unresolvedFields).toContain(lang === "bg" ? "[ДАТА НА СТАРТИРАНЕ]" : "[DATE OF LAUNCH]");
    });
  }
});

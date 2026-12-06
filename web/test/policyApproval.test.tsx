import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LegalDocument } from "../components/LegalDocument";
import { assessLegalPair, findLegalPlaceholders, indexableLegalPair, renderLegal } from "../lib/legal";

describe("unapproved public policies", () => {
  for (const lang of ["bg", "en"] as const) {
    for (const doc of ["terms", "privacy", "eula", "refund"] as const) {
      it(lang + " " + doc + " presents a draft without internal instructions", async () => {
        const { html, index } = await renderLegal(lang, doc);
        expect(index).toBe(false);
        expect(await indexableLegalPair(doc)).toBe(index);
        const rendered = renderToStaticMarkup(<LegalDocument {...{ doc, lang, html, index }} />);
        expect(rendered).toContain('data-legal-status="draft"');
        expect(rendered).toContain('data-legal-id="' + lang + "-" + doc + '"');
        expect(rendered).toContain(lang === "bg" ? "Проект за преглед" : "Draft for review");
        expect(rendered).toContain("ПЕШЕЦ ЕООД");
        expect(rendered).not.toMatch(/Android|Google Play|template prepared|шаблон, изготвен|mailto:|<time\b/i);
        expect(findLegalPlaceholders(rendered)).toEqual([]);
      });
    }
  }
  it("requires valid contacts and approval specific to the two texts and contact details", () => {
    const contacts = { support: "test@fixture.bg", privacy: "test@fixture.bg", phone: "+35920000000",
      dpo: "not-appointed", effectiveDate: "2026-12-06" };
    const bg = "# Заглавие", en = "# Header";
    const { index, digest } = assessLegalPair("terms", bg, en, contacts, undefined);
    expect(index).toBe(false);
    expect(assessLegalPair("terms", bg, en, contacts, digest).index).toBe(true);
    for (const change of [
      { support: "hi@example.org" }, { privacy: null }, { dpo: null },
      { effectiveDate: "2026-02-31" }, { phone: "+xx" },
    ]) {
      const invalid = { ...contacts, ...change };
      const fresh = assessLegalPair("terms", bg, en, invalid, undefined).digest;
      expect(assessLegalPair("terms", bg, en, invalid, fresh).index).toBe(false);
    }
    expect(assessLegalPair("terms", bg, en + "!", contacts, digest).index).toBe(false);
    expect(assessLegalPair("terms", bg, en, { ...contacts, phone: "+35920000001" }, digest).index).toBe(false);
    expect(assessLegalPair("privacy", bg, en, contacts, digest).index).toBe(false);
    expect(assessLegalPair("terms", bg, en + "[PHONE]", contacts, digest).usable).toBe(false);
  });

  it("includes one unmodified Auth link and no external resources in the bilingual email", () => {
    const template = readFileSync(new URL("../../supabase/templates/confirm-signup.html", import.meta.url), "utf8");
    expect(template.match(/{{[^}]+}}/g)).toEqual(["{{ .ConfirmationURL }}"]);
    expect(template.match(/href="[^"]+"/g)).toEqual(['href="{{ .ConfirmationURL }}"']);
    expect(template).not.toMatch(/<script|src=|url\(|https?:\/\//i);
    expect(template).toContain("Потвърди имейла ми");
    expect(template).toContain("Confirm my email");
  });
});

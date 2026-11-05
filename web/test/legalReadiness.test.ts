import { describe, expect, it } from "vitest";
import { findLegalPlaceholders } from "../lib/legal";

describe("unverified legal identities are never mistaken for completed disclosure", () => {
  it("flags English and Bulgarian company registration placeholders", () => {
    expect(findLegalPlaceholders("UIC [NUMBER], [ADDRESS], [SUPPORT E-MAIL]; effective [DATE OF LAUNCH]"))
      .toEqual(expect.arrayContaining(["[NUMBER]", "[ADDRESS]", "[SUPPORT E-MAIL]", "[DATE OF LAUNCH]"]));
    expect(findLegalPlaceholders("ЕИК [НОМЕР], [АДРЕС], [ИМЕЙЛ ЗА ПОДДРЪЖКА]"))
      .toEqual(expect.arrayContaining(["[НОМЕР]", "[АДРЕС]", "[ИМЕЙЛ ЗА ПОДДРЪЖКА]"]));
  });

  it("does not treat ordinary Markdown links, dates or factual warnings as placeholders", () => {
    expect(findLegalPlaceholders("See [Privacy Policy](/privacy). Valid from 2026-11-05.")).toEqual([]);
    expect(findLegalPlaceholders("Проверявайте етикетите за алергени.")).toEqual([]);
  });

  it("does not duplicate placeholders when the same field occurs repeatedly", () => {
    expect(findLegalPlaceholders("[ADDRESS] and [ADDRESS]")).toEqual(["[ADDRESS]"]);
  });
});

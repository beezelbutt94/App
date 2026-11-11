import { describe, expect, it } from "vitest";
import { escapeCsvCell } from "../../ops/sites/csv";

describe("KoShiYam QA CSV export", () => {
  it.each(["=SUM(1,1)", "+SUM(1,1)", "-1+2", "@IMPORTXML(A1)", "  =HYPERLINK(A1)", "\t=cmd", "\r@action"])(
    "neutralizes formula-like content from imported evidence: %s", value => {
      const escaped = escapeCsvCell(value);
      expect(escaped).toMatch(/^"'[\s\S]*"$/);
      expect(escaped).not.toBe(`"${value}"`);
    },
  );

  it("preserves ordinary Bulgarian text and safely doubles quote marks", () => {
    expect(escapeCsvCell('Меню "Неделя"; супа')).toBe('"Меню ""Неделя""; супа"');
  });
});

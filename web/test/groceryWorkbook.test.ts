import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { checkedExportLines, groceryWorkbook } from "../lib/groceryWorkbook";
import type { ExportLine } from "../lib/mealPlanView";
const row: ExportLine = { display_name: 'Домати "градински"; червени', quantity_needed: 0.5, unit: "kg", packs: 1,
  cost_eur: 2.5, checked: false, price_source: "baseline" };
const xmlParts = async (rows: ExportLine[]) => Object.fromEntries(Object.entries(unzipSync(await groceryWorkbook(rows)))
  .filter(([name]) => name.endsWith(".xml") || name.endsWith(".rels")).map(([name, data]) => [name, strFromU8(data)]));
describe("real grocery workbooks", () => {
  it("writes Bulgarian text, numeric quantities/costs and explicit estimate context in valid OpenXML parts", async () => {
    const parts = await xmlParts([row]);
    expect(parts["[Content_Types].xml"]).toContain("spreadsheetml");
    expect(parts["xl/workbook.xml"]).toContain("Покупки");
    expect(parts["xl/workbook.xml"]).toContain("Прочети");
    const all = Object.values(parts).join("\n");
    expect(all).toContain("Домати");
    expect(all).toContain("Ориентировъчна оценка");
    expect(all).toContain("не са потвърдени актуални магазинни оферти");
    const sheet = parts["xl/worksheets/sheet1.xml"]!;
    expect(sheet).toMatch(/<c\b[^>]*r="B2"[^>]*>\s*<v>0\.5<\/v>/);
    expect(sheet).toMatch(/<c\b[^>]*r="D2"[^>]*>\s*<v>1<\/v>/);
    expect(sheet).toMatch(/<c\b[^>]*r="E2"[^>]*>\s*<v>2\.5<\/v>/);
  });
  it("keeps spreadsheet-looking names as text without formula cells or external links", async () => {
    const names = ['=HYPERLINK("https://attacker.example","open")', "+SUM(1,1)", "@SUM(1)", "\t=1+1", "-1+2"];
    const parts = await xmlParts(names.map(display_name => ({ ...row, display_name })));
    const all = Object.values(parts).join("\n");
    expect(all).toContain("HYPERLINK");
    expect(all).not.toMatch(/<f(?:\s|>)/);
    expect(all).not.toContain('TargetMode="External"');
    expect(all).not.toContain("<hyperlinks");
  });
  it("preserves every row in the bounded export and supports an empty list", async () => {
    const parts = await xmlParts(Array.from({ length: 501 }, (_, i) => ({ ...row, display_name: `Продукт ${i + 1}` })));
    expect(parts["xl/worksheets/sheet1.xml"]!.match(/<row\b/g)).toHaveLength(502);
    const empty = await xmlParts([]);
    expect(empty["xl/worksheets/sheet1.xml"]!.match(/<row\b/g)).toHaveLength(1);
  });
  it.each([
    { quantity_needed: Number.NaN }, { quantity_needed: 0 }, { cost_eur: Number.POSITIVE_INFINITY },
    { cost_eur: -1 }, { cost_eur: null }, { packs: 1.5 }, { unit: "unknown" }, { display_name: " " },
    { cost_eur: "" }, { cost_eur: false }, { packs: "0x10" }, { quantity_needed: " " },
  ])("refuses invalid saved values instead of inventing zeros or missing rows: %o", change => {
    expect(() => checkedExportLines([{ ...row, ...change } as ExportLine])).toThrow("Invalid saved grocery data");
  });
});

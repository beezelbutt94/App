import writeExcelFile, { type SheetData } from "write-excel-file/node";
import type { ExportLine } from "./mealPlanView";

function savedNumber(value: unknown): number {
  if (typeof value !== "number" && (typeof value !== "string" ||
      !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))) {
    throw new Error("Invalid saved grocery data");
  }
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error("Invalid saved grocery data");
  return number;
}

/** Validate the saved projection before either format can claim it is a usable export. */
export function checkedExportLines(rows: ExportLine[]): ExportLine[] {
  return rows.map(row => {
    const quantity = savedNumber(row.quantity_needed), packs = savedNumber(row.packs), cost = savedNumber(row.cost_eur);
    if (typeof row.display_name !== "string" || !row.display_name.trim() ||
        !["kg", "l", "pc"].includes(row.unit) || typeof row.checked !== "boolean" ||
        typeof row.price_source !== "string" || !row.price_source ||
        quantity <= 0 || !Number.isInteger(packs) || packs < 0 || cost < 0) {
      throw new Error("Invalid saved grocery data");
    }
    return { ...row, quantity_needed: quantity, packs, cost_eur: cost };
  });
}

/** Text is always a string cell, including names starting with '='; never a formula or hyperlink. */
export async function groceryWorkbook(rows: ExportLine[]): Promise<Uint8Array<ArrayBuffer>> {
  const lines = checkedExportLines(rows);
  const headers = ["Продукт", "Необходимо количество", "Мярка", "Опаковки", "Сума EUR", "Купено", "Източник на цената"];
  const data: SheetData = [headers.map(value => ({ value, type: String, fontWeight: "bold",
    backgroundColor: "#173D32", textColor: "#FFFFFF" }))];
  for (const row of lines) data.push([
    { type: String, value: row.display_name },
    { type: Number, value: row.quantity_needed, format: "0.####" },
    { type: String, value: row.unit },
    { type: Number, value: row.packs, format: "0" },
    { type: Number, value: row.cost_eur, format: '0.00" €"' },
    { type: String, value: row.checked ? "Да" : "Не" },
    { type: String, value: row.price_source === "baseline" ? "Ориентировъчна оценка" : row.price_source },
  ]);
  const notes: SheetData = [
    [{ type: String, value: "КоШиЯм · Списък за покупки", fontWeight: "bold" }],
    ["Файлът съдържа записаните количества и суми за това меню."],
    ["Ориентировъчните оценки (baseline) не са потвърдени актуални магазинни оферти."],
    ["Останалите записани цени също може да са остарели. Провери цените, единиците и алергените преди покупка."],
    ["Мерни единици: kg — килограм; l — литър; pc — брой."],
  ];
  const buffer = await writeExcelFile([
    { sheet: "Покупки", data, stickyRowsCount: 1, columns: [44, 23, 12, 13, 16, 12, 30].map(width => ({ width })) },
    { sheet: "Прочети", data: notes, columns: [{ width: 110 }] },
  ]).toBuffer();
  return new Uint8Array(buffer);
}

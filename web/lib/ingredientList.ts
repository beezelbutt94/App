/**
 * The shopping list as the website shows it: one line per ingredient, with the amount the menu's recipes need.
 *
 * Menus made before the site became recipe-only stored a shop product, a pack count and prices on the same rows.
 * None of that is read here, so an old menu and a new one read the same way: the ingredient's own name and an
 * amount. The amount format mirrors `formatAmount` in backend/src/domain/grocery.ts; the tests share its examples.
 */

export type ListItem = {
  id: string;
  name: string;
  quantity_needed: number;
  unit: string;
  checked: boolean;
  category: string | null;
};

/** What is read from `grocery_items`. `ingredients(name_bg)` follows a row's ingredient to its Bulgarian name. */
export const LIST_COLUMNS = "id,display_name,quantity_needed,unit,checked,category,ingredients(name_bg)";

type Obj = Record<string, unknown>;
const record = (v: unknown): Obj | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** A row saved by the recipe-only planner is labelled "Картофи · 650 г": the part before the dot is the name. */
const labelName = (label: string) => label.split(" · ")[0]!.trim();

/** One database row as a list line, or null when it has no id to tick. */
export function listItem(row: unknown): ListItem | null {
  const r = record(row);
  if (!r || !text(r.id)) return null;
  // A many-to-one embed arrives as an object; some client versions type it as a one-element array.
  const ingredient = record(Array.isArray(r.ingredients) ? r.ingredients[0] : r.ingredients);
  const quantity = Number(r.quantity_needed);
  return {
    id: text(r.id),
    name: text(ingredient?.name_bg) || labelName(text(r.display_name)) || "Продукт",
    quantity_needed: Number.isFinite(quantity) ? quantity : NaN,
    unit: text(r.unit),
    checked: r.checked === true,
    category: text(r.category) || null,
  };
}

/** The list lines in the order a household reads them: by name. */
export function listItems(rows: readonly unknown[] | null | undefined): ListItem[] {
  return (rows ?? []).flatMap((row) => listItem(row) ?? [])
    .sort((a, b) => a.name.localeCompare(b.name, "bg") || a.id.localeCompare(b.id));
}

const EPS = 1e-9;
const roundUp = (n: number, step: number) => Math.ceil(n / step - EPS) * step;
const decimal = (n: number) => String(n).replace(".", ",");
const KILOGRAMS = new Set(["kg", "кг"]);
const LITRES = new Set(["l", "л"]);
const PIECES = new Set(["pc", "pcs", "бр", "бр.", "брой"]);

/**
 * An amount as a cook reads it: "650 г", "1,25 кг", "200 мл", "3 бр.". Rounded up, never down, so the list cannot
 * ask for less than the recipes use: to 10 g or ml under a kilogram or litre, to 50 g or ml above.
 */
export function formatAmount(quantity: number, unit: string): string {
  if (!Number.isFinite(quantity) || quantity < 0) return "—";
  const u = unit.trim().toLowerCase();
  if (PIECES.has(u)) return `${Math.ceil(quantity - EPS)} бр.`;
  const mass = KILOGRAMS.has(u);
  if (!mass && !LITRES.has(u)) return `${decimal(quantity)} ${unit.trim()}`.trim();
  const thousandths = Math.round(quantity * 1000);
  if (thousandths < 1000) {
    const rounded = roundUp(thousandths, 10);
    if (rounded < 1000) return `${rounded} ${mass ? "г" : "мл"}`;
  }
  return `${decimal(roundUp(thousandths, 50) / 1000)} ${mass ? "кг" : "л"}`;
}

/** The list as a file for a spreadsheet: ingredient, amount and whether it is already bought. */
export function listCsv(items: readonly ListItem[]): string {
  const rows = [["Продукт", "Количество", "Купено"], ...items.map((item) =>
    [item.name, formatAmount(item.quantity_needed, item.unit), item.checked ? "Да" : "Не"])];
  return "\uFEFF" + rows.map((row) => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}

function csvField(input: string): string {
  // Excel and LibreOffice can evaluate a cell beginning with =, +, -, @ or a tab as a formula.
  const safe = /^[\s\u0000-\u001f]*[=+@\-]/.test(input) ? "'" + input : input;
  return '"' + safe.replace(/"/g, '""') + '"';
}

import { createHash } from "node:crypto";
import { evidenceLabel, issueLink, STORES } from "../brochure-sources.js";

const version = "board-brochure-v1";
const featureUrl = "https://koshiyam.app/broshuri";

function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function displayDate(value: string) {
  return value.split("-").reverse().join(".");
}

// Same UTF-8 tuple contract as scrapers/koshiyam_scrapers/promotion_hash.py.
// Use a separate version so editorial text cannot reuse a paid parsing result.
export function draftId(chain: string, key: string, from: string, to: string) {
  const identity = JSON.stringify([chain, key, "bg", version, from + " " + to]);
  const hex = createHash("sha256").update(identity).digest("hex");
  // UUIDv8, with stable version and variant bits, fits the existing board primary key.
  return [hex.slice(0,8), hex.slice(8,12), "8" + hex.slice(13,16),
    (8 | (Number.parseInt(hex[16]!, 16) & 3)).toString(16) + hex.slice(17,20), hex.slice(20,32)].join("-");
}

export function brochureDraft(input: unknown, today: string) {
  if (!input || typeof input !== "object" || !validDate(today)) return null;
  const row = input as Record<string, unknown>;
  const { valid_from: from, valid_to: to, source_url: url } = row;
  if (row.kind !== "brochure" || row.status !== "published" || !validDate(from) || !validDate(to) ||
      from > today || to < today || Date.parse(to) - Date.parse(from) > 366 * 86400000 ||
      row.description !== evidenceLabel(from, to) || typeof url !== "string" || url.length > 2048) return null;
  const link = issueLink(url);
  if (!link || link.url.includes("#") || /[\[\]<>@\s]|%(?:5b|5d|40|3c|3e)/i.test(link.url)) return null;
  const query = new URL(link.key).searchParams;
  if ([...query.keys()].some(k => !["catalog", "flyx", "id"].includes(k) || query.getAll(k).length !== 1)) return null;
  const store = STORES[link.chain].name;
  if (row.source_label !== store + " (официален сайт)") return null;
  // No retailer prose, article title, price or user text is interpolated.
  const title = "Как да провериш брошурата на " + store + " за " + displayDate(from) + " – " + displayDate(to);
  const body = [
    "Отвори „Брошури“ в КоШиЯм и избери " + store + ". Сравни периода на изданието с деня, в който ще пазаруваш.",
    "Провери разфасовката, условията за клиентска карта и дали предложението важи за твоя магазин. Наличността не е потвърдена.",
    "Провери състава, обозначените алергени и предупрежденията за следи върху самата опаковка. Брошурата не замества етикета.",
    featureUrl,
  ].join("\n\n");
  return {
    id: draftId(link.chain, link.key, from, to), title, body,
    sources: [{ title: "Брошури в КоШиЯм", url: featureUrl }, { title: store, url: link.url }],
    status: "pending" as const, cost_status: "uncosted" as const, costing: null, prompt_version: version,
  };
}

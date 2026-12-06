import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { marked } from "marked";

export const LEGAL_DOCS = {
  terms: { file: "terms-of-service", bg: "Общи условия", en: "Terms of Service" },
  privacy: { file: "privacy-policy", bg: "Политика за поверителност", en: "Privacy Policy" },
  eula: { file: "eula", bg: "Лицензионно споразумение", en: "Licence Agreement (EULA)" },
  refund: { file: "refund-and-cancellation-policy", bg: "Прекратяване и възстановяване", en: "Refund & Cancellation" },
  disclaimer: { file: "health-and-allergy-disclaimer", bg: "Здраве и алергии", en: "Health & Allergy Disclaimer" },
} as const;

export type LegalSlug = keyof typeof LEGAL_DOCS;
export type Lang = "bg" | "en";

export const isLegalSlug = (s: string): s is LegalSlug => Object.hasOwn(LEGAL_DOCS, s);

/** Recognize only legal-draft placeholders, not ordinary Markdown links. */
const DRAFT_FIELDS = [
  "DATE OF LAUNCH", "SUPPORT E-MAIL", "PRIVACY E-MAIL", "NUMBER",
  "ADDRESS", "PHONE", "VAT NUMBER", "DATA PROTECTION OFFICER",
  "ДАТА НА СТАРТИРАНЕ", "ИМЕЙЛ ЗА ПОДДРЪЖКА", "ИМЕЙЛ ЗА ПОВЕРИТЕЛНОСТ",
  "НОМЕР", "АДРЕС", "ТЕЛЕФОН", "ДДС НОМЕР", "ДЛЪЖНОСТНО ЛИЦЕ",
];

export function findLegalPlaceholders(markdown: string): string[] {
  const found = new Set<string>();
  for (const match of markdown.matchAll(/\[([^\]\r\n]{2,120})\]/g)) {
    const label = match[1]?.trim().toLocaleUpperCase() ?? "";
    if (DRAFT_FIELDS.some(field => label === field || label.startsWith(field + " ") || label.startsWith(field + ","))) {
      found.add(match[0]);
    }
  }
  return [...found];
}


// Public operator facts only. Populate after verifying mailbox delivery, phone ownership
// and publication. Null means unknown. Set dpo to "not-appointed" only if confirmed.
export interface LegalContacts {
  support: string | null;
  privacy: string | null;
  phone: string | null;
  effectiveDate: string | null;
  dpo: string | null;
}
// Once the approved policy set is published, pin its first publication time
// from the deployment record in UTC. Rebuilds never reset the effective date.
const firstPublishedAtUtc: string | null = null;
export function firstPublicationDate(utc: string | null): string | null {
  if (!utc || !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(utc)) return null;
  const instant = new Date(utc);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 19) !== utc.slice(0, 19))
    return null;
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(instant);
  return ["year", "month", "day"].map(k => parts.find(p => p.type === k)!.value).join("-");
}

export const operatorContacts: Readonly<LegalContacts> = {
  support: null, privacy: null, phone: "+359897903231",
  effectiveDate: firstPublicationDate(firstPublishedAtUtc), dpo: null,
};

// Record a digest only after review of both documents and all published operator facts.
// A later edit invalidates the pair for public approval and indexing.
const approvedPairDigests: Partial<Record<LegalSlug, string>> = {};

const validEmail = (v: string | null) => !!v &&
  /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v) &&
  !/(?:@|\.)(?:example\.(?:com|net|org)|example|invalid|test|localhost)$/i.test(v);
const validDay = (v: string | null) => !!v && /^20\d\d-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

export const validBusinessPhone = (phone: string | null) =>
  /^\+[1-9]\d{7,14}$/.test(phone ?? "");

function missingContacts(c: LegalContacts): (keyof LegalContacts)[] {
  const missing: (keyof LegalContacts)[] = [];
  if (!validEmail(c.support)) missing.push("support");
  if (!validEmail(c.privacy)) missing.push("privacy");
  if (!validBusinessPhone(c.phone)) missing.push("phone");
  if (!validDay(c.effectiveDate)) missing.push("effectiveDate");
  if (c.dpo !== "not-appointed" && !validEmail(c.dpo)) missing.push("dpo");
  return missing;
}

export function assessLegalPair(slug: LegalSlug, bg: string, en: string, contacts: LegalContacts,
                                approvedDigest: string | undefined) {
  const digest = createHash("sha256").update(JSON.stringify([slug, bg, en, contacts])).digest("hex");
  const usable = [bg, en].every(text =>
    /^#\s+\S/m.test(text) && !findLegalPlaceholders(text).length &&
    !/template prepared|шаблон, изготвен|\[square brackets\]|\[квадратни скоби\]/i.test(text));
  // The health notice is informational. It is not an operator contract.
  const missing = slug === "disclaimer" ? [] : missingContacts(contacts);
  const index = usable && (slug === "disclaimer" || (missing.length === 0 && approvedDigest === digest));
  return { digest, usable, index, missing };
}

async function readPair(slug: LegalSlug) {
  const read = (lang: Lang) => readFile(path.join(process.cwd(), "content", "legal", lang,
    LEGAL_DOCS[slug].file + ".md"), "utf8");
  const [bg, en] = await Promise.all([read("bg"), read("en")]);
  return { bg, en, ...assessLegalPair(slug, bg, en, operatorContacts, approvedPairDigests[slug]) };
}

export async function indexableLegalPair(slug: LegalSlug): Promise<boolean> {
  return (await readPair(slug)).index;
}

export async function renderLegal(lang: Lang, slug: LegalSlug) {
  const pair = await readPair(slug);
  if (!pair.usable) throw new Error("Unfinished legal source: " + slug);
  const markdown = pair[lang];
  const title = markdown.match(/^#\s+(.+)$/m)?.[1] ?? LEGAL_DOCS[slug][lang];
  return { title, html: await marked.parse(markdown), index: pair.index, unresolvedFields: pair.missing };
}

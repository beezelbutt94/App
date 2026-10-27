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

export async function renderLegal(lang: Lang, slug: LegalSlug): Promise<{ title: string; html: string }> {
  const file = path.join(process.cwd(), "content", "legal", lang, `${LEGAL_DOCS[slug].file}.md`);
  const markdown = await readFile(file, "utf8");
  const title = markdown.match(/^#\s+(.+)$/m)?.[1] ?? LEGAL_DOCS[slug][lang];
  return { title, html: await marked.parse(markdown) };
}

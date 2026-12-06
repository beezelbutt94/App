import { LegalDocument } from "@/components/LegalDocument";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { indexableLegalPair, isLegalSlug, LEGAL_DOCS, renderLegal } from "@/lib/legal";

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(LEGAL_DOCS).map((doc) => ({ doc }));

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const { doc } = await params;
  if (!isLegalSlug(doc)) return {};
  const index = await indexableLegalPair(doc);
  return { robots: { index, follow: true }, title: LEGAL_DOCS[doc].bg, description: `${LEGAL_DOCS[doc].bg} — информация за използването на КоШиЯм.`, alternates: { canonical: `/${doc}`, ...(index && { languages: { bg: `/${doc}`, en: `/en/${doc}` } }) } };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  if (!isLegalSlug(doc)) notFound();
  const { html, index } = await renderLegal("bg", doc);
  return (
    <SiteShell lang="bg" alternate={`/en/${doc}`}>
      <LegalDocument lang="bg" doc={doc} html={html} index={index} />
    </SiteShell>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { isLegalSlug, LEGAL_DOCS, renderLegal } from "@/lib/legal";

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(LEGAL_DOCS).map((doc) => ({ doc }));

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const { doc } = await params;
  return isLegalSlug(doc) ? { title: LEGAL_DOCS[doc].bg, description: `${LEGAL_DOCS[doc].bg} — информация за използването на КоШиЯм.`, alternates: { canonical: `/${doc}`, languages: { bg: `/${doc}`, en: `/en/${doc}` } } } : {};
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  if (!isLegalSlug(doc)) notFound();
  const { html } = await renderLegal("bg", doc);
  return (
    <SiteShell lang="bg" alternate={`/en/${doc}`}>
      <article className="legal" dangerouslySetInnerHTML={{ __html: html }} />
    </SiteShell>
  );
}

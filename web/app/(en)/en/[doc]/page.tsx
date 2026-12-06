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
  return { robots: { index, follow: true }, title: LEGAL_DOCS[doc].en, description: `${LEGAL_DOCS[doc].en} — information about using KoShiYam.`, alternates: { canonical: `/en/${doc}`, ...(index && { languages: { bg: `/${doc}`, en: `/en/${doc}` } }) } };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  if (!isLegalSlug(doc)) notFound();
  const { html, unresolvedFields } = await renderLegal("en", doc);
  return (
    <SiteShell lang="en" alternate={`/${doc}`}>
      {unresolvedFields.length > 0 && <p className="alert" role="status">This document still contains unverified contact details or an effective date and has not been finally approved. The legal company name, UIC and registered office were checked against public company-register records.</p>}
      <article className="legal" dangerouslySetInnerHTML={{ __html: html }} />
    </SiteShell>
  );
}

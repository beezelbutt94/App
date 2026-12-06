import type { MetadataRoute } from "next";
import { getBlogPosts, postHref } from "@/lib/blog";
import { LEGAL_DOCS, indexableLegalPair, type LegalSlug } from "@/lib/legal";
const BASE="https://koshiyam.app";
const publicRoutes=["","/en","/blog","/en/blog","/download","/en/download","/help","/en/help","/broshuri","/en/brochures","/guides","/en/guides","/guides/sedmichno-menyu-za-semeystvo","/en/guides/weekly-meal-plan-for-four","/forum","/media"];
export const revalidate=3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const legalRoutes = (await Promise.all((Object.keys(LEGAL_DOCS) as LegalSlug[]).map(async doc =>
    (await indexableLegalPair(doc)) ? [`/${doc}`, `/en/${doc}`] : []
  ))).flat();
  const fixed:MetadataRoute.Sitemap=[...publicRoutes,...legalRoutes].map(path=>({url:BASE+(path||"/"),changeFrequency:path===""||path==="/en"||path.endsWith("/blog")?"weekly":"monthly",priority:path===""||path==="/en"?1:0.4}));
  const posts=(await Promise.all([getBlogPosts("bg"),getBlogPosts("en")])).flat();
  return [...fixed,...posts.map(p=>({url:BASE+postHref(p),lastModified:p.publishedAt,changeFrequency:"monthly" as const,priority:p.section==="maintenance"?0.3:0.6}))];
}

import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";
import { issueLink, evidenceLabel, type Chain } from "./brochure-sources";

export interface BrochureItem { id: string; chain: Chain; url: string; key: string; title: string | null; validFrom: string | null; validTo: string | null }
const isoDate = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s+"T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === s;
};

export function sofiaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(now);
}

export function parseBrochure(row: unknown, today: string): BrochureItem | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.source_url !== "string" || !isoDate(r.valid_from) ||
    !isoDate(r.valid_to) || r.valid_from > r.valid_to || r.valid_from > today || r.valid_to < today) return null;
  const link = issueLink(r.source_url);
  if (!link) return null;
  // Retain genuine legacy issue links, but their old synthetic or snippet-based periods are unverified.
  const dated = r.description === evidenceLabel(r.valid_from, r.valid_to);
  return { id: r.id, ...link, title: dated && typeof r.title === "string" && !/^Брошура [^:]+: \d\d\./.test(r.title) ? r.title.trim().slice(0,180) || null : null, validFrom: dated ? r.valid_from : null, validTo: dated ? r.valid_to : null };
}

/** Return null for an unavailable feed; the component independently renders the seven directory links. */
export async function getBrochures(fetcher: typeof fetch = fetch): Promise<BrochureItem[] | null> {
  const today = sofiaToday();
  const url = SUPABASE_URL+"/rest/v1/media_library?select=id,title,description,source_url,valid_from,valid_to&kind=eq.brochure&status=eq.published&valid_from=lte."+today+"&valid_to=gte."+today+"&order=valid_from.desc&limit=200";
  try {
    const res = await fetcher(url, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer "+SUPABASE_ANON_KEY },
      next: { revalidate: 900, tags: ["brochures"] }, signal: AbortSignal.timeout(8000) } as RequestInit);
    if (!res.ok) return null;
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) return null;
    const issues = new Map<string, BrochureItem>();
    for (const row of rows) {
      const item = parseBrochure(row, today);
      if (!item) continue;
      const previous = issues.get(item.key);
      if (!previous || (!previous.validFrom && item.validFrom)) issues.set(item.key, item);
    }
    return [...issues.values()];
  } catch {
    console.warn("Brochure feed unavailable");
    return null;
  }
}

export const shortDate = (iso: string) => iso.slice(8,10)+"."+iso.slice(5,7)+"."+iso.slice(0,4);

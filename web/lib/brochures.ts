/** Current store brochures (koshiyam.app/broshuri), kept up to date by the brochures agent. Untrusted rows are checked. */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

export interface BrochureItem { id: string; title: string; store: string; url: string; validFrom: string; validTo: string }
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function sofiaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(now);
}

export function parseBrochure(row: unknown, today: string): BrochureItem | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.title !== "string" || typeof r.source_url !== "string" ||
      typeof r.valid_from !== "string" || typeof r.valid_to !== "string" || !DATE.test(r.valid_from) || !DATE.test(r.valid_to)) return null;
  if (r.valid_to < today) return null;
  try {
    const u = new URL(r.source_url);
    if (u.protocol !== "https:" || u.username || u.password) return null;
  } catch { return null; }
  const store = (typeof r.source_label === "string" ? r.source_label : "").replace(/\s*\(.*\)\s*$/, "").trim().slice(0, 60) || new URL(r.source_url).hostname;
  return { id: r.id, title: r.title.slice(0, 180), store, url: r.source_url, validFrom: r.valid_from, validTo: r.valid_to };
}

/** Published brochures still valid today, grouped by store (store order: soonest-ending first). */
export async function getBrochures(fetcher: typeof fetch = fetch): Promise<{ store: string; items: BrochureItem[] }[] | null> {
  const today = sofiaToday();
  const url = `${SUPABASE_URL}/rest/v1/media_library?select=id,title,source_label,source_url,valid_from,valid_to&kind=eq.brochure&status=eq.published&valid_to=gte.${today}&order=valid_to.asc&limit=200`;
  try {
    const res = await fetcher(url, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      next: { revalidate: 900, tags: ["brochures"] }, signal: AbortSignal.timeout(8000) } as RequestInit);
    if (!res.ok) return null;
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) return null;
    const groups = new Map<string, BrochureItem[]>();
    for (const b of rows.map((r) => parseBrochure(r, today)).filter((b): b is BrochureItem => b !== null)) {
      groups.set(b.store, [...(groups.get(b.store) ?? []), b]);
    }
    return [...groups].map(([store, items]) => ({ store, items })).sort((a, b) => a.store.localeCompare(b.store, "bg"));
  } catch {
    return null;
  }
}

export const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

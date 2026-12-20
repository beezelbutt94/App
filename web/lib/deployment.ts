// Only exact, reviewed origins may receive a session. Generic .vercel.app
// suffixes include unrelated deployments and production aliases.
const productionApi = "https://api.koshiyam.app";
const productionDb = "https://vrmcostsvticqtyqycky.supabase.co";
export const qaDb = "https://bzetosmkckoqnbcrgmwd.supabase.co";
export const qaApis = [
  "https://koshiyam-api-git-codex-launch-repair-20261220-bigar1234-7811.vercel.app",
  "https://koshiyam-api-git-audit-web-pwa-integratio-aa57f5-bigar1234-7811.vercel.app",
  "https://koshiyam-api-git-fix-backend-npm-script-approval-bigar1234-7811.vercel.app",
  "https://koshiyam-api-git-fix-koshiyam-pwa-20261206-bigar1234-7811.vercel.app",
];

/** Use the same reviewed targets for Next build headers and server-side requests. */
export function deployment(e: Record<string, string | undefined>) {
  const api = e.API_BASE_URL?.replace(/\/$/, "") ?? productionApi;
  const admin = e.ADMIN_API_BASE_URL?.replace(/\/$/, "") ?? productionApi;
  const db = e.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ?? productionDb;
  const target = e.VERCEL_TARGET_ENV || e.VERCEL_ENV;
  const preview = (target && target !== "production" && target !== "development") || e.VERCEL_ENV === "preview";
  if (admin !== api) throw new Error("Unexpected administrator API origin");
  if (db === qaDb && qaApis.includes(api) && e.VERCEL_ENV !== "production" && target !== "production") {
    if (!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "")) {
      throw new Error("Invalid NEXT_PUBLIC_SUPABASE_ANON_KEY for QA");
    }
    return { api, db, qa: true };
  }
  if (preview || api !== productionApi || db !== productionDb) {
    throw new Error("Check API_BASE_URL, ADMIN_API_BASE_URL and NEXT_PUBLIC_SUPABASE_URL for this deployment");
  }
  return { api, db, qa: false };
}

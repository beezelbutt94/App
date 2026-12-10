// Only exact, reviewed origins may receive a session. Generic .vercel.app
// suffixes include unrelated deployments and production aliases.
const productionApi = "https://api.koshiyam.app";
const productionDb = "https://vrmcostsvticqtyqycky.supabase.co";
export const qaDb = "https://bzetosmkckoqnbcrgmwd.supabase.co";
export const qaApis = [
  "https://koshiyam-api-git-audit-web-pwa-integratio-aa57f5-bigar1234-7811.vercel.app",
  "https://koshiyam-api-git-fix-backend-npm-script-approval-bigar1234-7811.vercel.app",
  "https://koshiyam-api-git-fix-koshiyam-pwa-20261206-bigar1234-7811.vercel.app",
];

type Vars = Record<string, string | undefined>;
const origin = (v?: string) => v?.replace(/\/$/, "");

export function deployment(e: Vars) {
  const api = origin(e.API_BASE_URL), admin = origin(e.ADMIN_API_BASE_URL);
  const db = origin(e.NEXT_PUBLIC_SUPABASE_URL);
  if (e.VERCEL_ENV === "production" && (!e.VERCEL_TARGET_ENV || e.VERCEL_TARGET_ENV === "production")) {
    if ((api && api !== productionApi) || (admin && admin !== productionApi)) {
      throw new Error("Unexpected administrator API origin");
    }
    if (db && db !== productionDb) throw new Error("Unexpected production Supabase origin");
    return { mode: "production", db: productionDb, api: productionApi };
  }
  if (db === qaDb && api && qaApis.includes(api) && api === admin &&
      /^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "")) {
    return { mode: "qa", db, api };
  }
  return { mode: "public", db: "https://disabled.invalid", api: "https://disabled.invalid" };
}

export function adminApiOrigin() {
  const current = deployment(process.env);
  if (current.mode === "public" ||
      (process.env.KSY_PUBLIC_API_ORIGIN && current.api !== process.env.KSY_PUBLIC_API_ORIGIN)) {
    throw new Error("Unexpected administrator API origin");
  }
  return current.api;
}

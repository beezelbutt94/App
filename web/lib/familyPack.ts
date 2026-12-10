import { deployment } from "./deployment";
import { API_BASE_URL, SUPABASE_URL, WEB_MODE } from "./config";

export function familyPackPreview(): boolean {
  if (process.env.VERCEL_ENV !== "preview" || WEB_MODE !== "qa") return false;
  const runtime = deployment(process.env);
  return runtime.mode === "qa" && runtime.db === SUPABASE_URL && runtime.api === API_BASE_URL;
}

export function familyPackEnabled(): boolean {
  return process.env.FAMILY_PACK_PILOT === "enabled" && familyPackPreview();
}

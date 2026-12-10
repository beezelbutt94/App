import { SUPABASE_URL, WEB_MODE } from "@/lib/config";
import { qaDb } from "@/lib/deployment";

export function browserLinkEnabled() {
  return process.env.KOSHIYAM_BROWSER_LINK === "1"
    && process.env.VERCEL_ENV === "preview" && WEB_MODE === "qa" && SUPABASE_URL === qaDb;
}

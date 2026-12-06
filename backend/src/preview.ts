const qaDb = "https://bzetosmkckoqnbcrgmwd.supabase.co";
const previewApi = [
  "https://koshiyam-api-git-audit-web-pwa-integratio-aa57f5-bigar1234-7811.vercel.app",
  "https://koshiyam-api-git-fix-backend-npm-script-approval-bigar1234-7811.vercel.app",
  "https://koshiyam-api-git-fix-koshiyam-pwa-20261206-bigar1234-7811.vercel.app",
];
const previewWeb = [
  "https://koshiyam-web-git-fix-backend-npm-script-approval-bigar1234-7811.vercel.app",
  "https://koshiyam-36vd9k85g-bigar1234-7811.vercel.app",
  "https://koshiyam-web-git-fix-koshiyam-pwa-20261206-bigar1234-7811.vercel.app",
];

/** API previews must never inherit production targets, live billing or AI jobs. */
export function assertIsolatedPreview(e: Record<string, string | undefined>) {
  if (e.VERCEL_ENV === "production" && (!e.VERCEL_TARGET_ENV || e.VERCEL_TARGET_ENV === "production")) return;
  if (!e.VERCEL && !e.VERCEL_ENV && !e.VERCEL_TARGET_ENV) {
    // Preserve the repository's existing scheduled production integrations.
    if (e.GITHUB_ACTIONS === "true" && e.GITHUB_REPOSITORY === "beezelbutt94/App" &&
        e.GITHUB_REF === "refs/heads/main" &&
        ["schedule", "workflow_dispatch", "push"].includes(e.GITHUB_EVENT_NAME ?? "")) return;
    // Non-Vercel tests can run with fixtures. Reject local use of the live DB.
    if (e.SUPABASE_URL && new URL(e.SUPABASE_URL).hostname.replace(/\.$/, "") === "vrmcostsvticqtyqycky.supabase.co") {
      throw new Error("Production database outside production");
    }
    return;
  }
  if (e.SUPABASE_URL !== qaDb ||
      (e.SUPABASE_JWKS_URL && e.SUPABASE_JWKS_URL !== qaDb + "/auth/v1/.well-known/jwks.json") ||
      !previewApi.includes(e.PUBLIC_BASE_URL ?? "") ||
      !previewWeb.includes(e.WEB_APP_URL ?? "") ||
      (e.STRIPE_SECRET_KEY && !/^(sk|rk)_test_/.test(e.STRIPE_SECRET_KEY)) ||
      e.PLANNER !== "library" || e.AI_NORMALIZATION_ENABLED === "1" || e.BOARD_CMO_SCHEDULED === "1") {
    throw new Error("Isolated preview endpoints and library mode required");
  }
}

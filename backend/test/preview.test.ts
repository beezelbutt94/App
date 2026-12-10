import { describe, expect, it } from "vitest";
import { assertIsolatedPreview } from "../src/preview.js";

const qa = {
  VERCEL_ENV: "preview", SUPABASE_URL: "https://bzetosmkckoqnbcrgmwd.supabase.co",
  PUBLIC_BASE_URL: "https://koshiyam-api-git-audit-web-pwa-integratio-aa57f5-bigar1234-7811.vercel.app",
  WEB_APP_URL: "https://koshiyam-36vd9k85g-bigar1234-7811.vercel.app", PLANNER: "library",
};
describe("Preview isolation", () => {
  it("accepts isolated QA and preserves existing production behavior", () => {
    expect(() => assertIsolatedPreview(qa)).not.toThrow();
    expect(() => assertIsolatedPreview({ VERCEL_ENV: "production" })).not.toThrow();
  });
  it.each([
    { SUPABASE_URL: "https://vrmcostsvticqtyqycky.supabase.co" },
    { WEB_APP_URL: "https://koshiyam.app" }, { PUBLIC_BASE_URL: "https://api.koshiyam.app" },
    { SUPABASE_JWKS_URL: "https://other.example" }, { PLANNER: "auto" },
    { AI_NORMALIZATION_ENABLED: "1" }, { BOARD_CMO_SCHEDULED: "1" },
    { STRIPE_SECRET_KEY: "sk_live_fixture" }, { WEB_APP_URL: undefined },
  ])("rejects production targets and paid automation", (patch) => {
    expect(() => assertIsolatedPreview({ ...qa, ...patch })).toThrow("Isolated preview");
  });
  it("rejects production DB from local tests", () => {
    expect(() => assertIsolatedPreview({ SUPABASE_URL: "https://vrmcostsvticqtyqycky.supabase.co" }))
      .toThrow("Production database outside production");
  });
});

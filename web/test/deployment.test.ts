import { describe, expect, it } from "vitest";
import { deployment, qaApis, qaDb } from "../lib/deployment";

const preview = {
  VERCEL_ENV: "preview",
  API_BASE_URL: qaApis[0],
  ADMIN_API_BASE_URL: qaApis[0],
  NEXT_PUBLIC_SUPABASE_URL: qaDb,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_" + "q".repeat(18),
};

describe("deployment boundaries", () => {
  it("keeps the production defaults and accepts a matching QA pair", () => {
    expect(deployment({ VERCEL_ENV: "production" }).qa).toBe(false);
    expect(deployment(preview)).toMatchObject({ qa: true, db: qaDb, api: qaApis[0] });
  });
  it.each(qaApis)("allows only the exact reviewed API %s paired with QA", (api) => {
    expect(deployment({ ...preview, API_BASE_URL: api, ADMIN_API_BASE_URL: api })).toEqual({ api, db: qaDb, qa: true });
    const impostor = api + ".invalid";
    expect(() => deployment({ ...preview, API_BASE_URL: impostor, ADMIN_API_BASE_URL: impostor })).toThrow();
  });
  it.each([
    { VERCEL_ENV: "preview" },
    { ...preview, VERCEL_ENV: "production" },
    { ...preview, NEXT_PUBLIC_SUPABASE_ANON_KEY: "" },
    { ...preview, ADMIN_API_BASE_URL: "https://third-party.invalid" },
    { ...preview, NEXT_PUBLIC_SUPABASE_URL: "" },
    { ...preview, API_BASE_URL: "https://not-approved.vercel.app", ADMIN_API_BASE_URL: "https://not-approved.vercel.app" },
  ])("rejects unpaired or unreviewed deployment settings", (settings) => {
    expect(() => deployment(settings)).toThrow();
  });
});

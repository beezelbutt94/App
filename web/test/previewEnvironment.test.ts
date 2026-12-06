import { describe, expect, it } from "vitest";
import { validatePreviewEnvironment } from "../lib/previewEnvironment";

const jwt = (claims: object) => `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
const preview = {
  VERCEL_ENV: "preview",
  NEXT_PUBLIC_SUPABASE_URL: "https://testproject.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test",
  API_BASE_URL: "https://api-preview.vercel.app",
  ADMIN_API_BASE_URL: "https://api-preview.vercel.app",
};

describe("preview isolation", () => {
  it("requires explicit isolated data and both API origins", () => {
    expect(() => validatePreviewEnvironment(preview)).not.toThrow();
    for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "API_BASE_URL", "ADMIN_API_BASE_URL"]) {
      expect(() => validatePreviewEnvironment({ ...preview, [key]: undefined })).toThrow();
    }
  });
  it("rejects production Supabase and API fallbacks", () => {
    expect(() => validatePreviewEnvironment({ ...preview, NEXT_PUBLIC_SUPABASE_URL: "https://vrmcostsvticqtyqycky.supabase.co" })).toThrow();
    for (const key of ["API_BASE_URL", "ADMIN_API_BASE_URL"]) {
      for (const value of ["https://api.koshiyam.app", "https://koshiyam.app", "https://api.koshiyam.app.", "http://api-preview.vercel.app", "https://api-preview.vercel.app/path", "https://user:password@api-preview.vercel.app"]) {
        expect(() => validatePreviewEnvironment({ ...preview, [key]: value })).toThrow();
      }
    }
  });
  it("allows only a matching anon JWT or a publishable key", () => {
    expect(() => validatePreviewEnvironment({ ...preview, NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt({ role: "anon", ref: "testproject" }) })).not.toThrow();
    for (const key of [jwt({ role: "anon", ref: "vrmcostsvticqtyqycky" }), jwt({ role: "service_role", ref: "testproject" }), "sb_secret_unsafe", "malformed"]) {
      expect(() => validatePreviewEnvironment({ ...preview, NEXT_PUBLIC_SUPABASE_ANON_KEY: key })).toThrow();
    }
  });
  it("keeps production and ordinary local builds compatible", () => {
    expect(() => validatePreviewEnvironment({ VERCEL_ENV: "production" })).not.toThrow();
    expect(() => validatePreviewEnvironment({})).not.toThrow();
  });
});

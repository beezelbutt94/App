import { afterEach, describe, expect, it, vi } from "vitest";

async function freshConfig() {
  vi.resetModules();
  return import("../lib/config");
}

afterEach(() => vi.unstubAllEnvs());

describe("public Supabase configuration", () => {
  it("treats blank values (an unedited .env.example) as unset instead of passing an empty key to Supabase", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "  ");
    const config = await freshConfig();
    expect(config.SUPABASE_URL).toBe("https://vrmcostsvticqtyqycky.supabase.co");
    expect(config.SUPABASE_ANON_KEY.startsWith("eyJ")).toBe(true);
  });

  it("uses configured values, trimmed", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", " https://example.supabase.co ");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test\n");
    const config = await freshConfig();
    expect(config.SUPABASE_URL).toBe("https://example.supabase.co");
    expect(config.SUPABASE_ANON_KEY).toBe("sb_publishable_test");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

const base = {
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40), ANTHROPIC_API_KEY: "sk-ant-test-key",
  PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20),
};

describe("env", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it("rejects production data and origins in a preview", async () => {
    for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("WEB_APP_URL", "https://web-preview.vercel.app");
    vi.stubEnv("SUPABASE_URL", "https://vrmcostsvticqtyqycky.supabase.co");
    let module = await import("../src/env.js");
    expect(() => module.env()).toThrow("isolated Supabase");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("PUBLIC_BASE_URL", "https://api.koshiyam.app");
    vi.resetModules();
    module = await import("../src/env.js");
    expect(() => module.env()).toThrow("origins");
    vi.stubEnv("PUBLIC_BASE_URL", "https://api-preview.vercel.app");
    vi.stubEnv("WEB_APP_URL", "https://koshiyam.app");
    vi.resetModules();
    module = await import("../src/env.js");
    expect(() => module.env()).toThrow("origins");
    vi.stubEnv("WEB_APP_URL", "https://web-preview.vercel.app");
    vi.resetModules();
    module = await import("../src/env.js");
    expect(module.env().SUPABASE_URL).toBe("https://example.supabase.co");
  });

  it("boots whatever the Stripe key looks like, and trims it", async () => {
    for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
    vi.stubEnv("STRIPE_SECRET_KEY", "  pk_live_publishable  ");
    const { env } = await import("../src/env.js");
    expect(env().STRIPE_SECRET_KEY).toBe("pk_live_publishable");
  });

  it("treats an empty Stripe key as missing", async () => {
    for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const { env } = await import("../src/env.js");
    expect(env().STRIPE_SECRET_KEY).toBeUndefined();
  });
});

describe("usableStripeKey", () => {
  it("accepts secret and restricted keys only", async () => {
    const { usableStripeKey } = await import("../src/billing/stripe.js");
    expect(usableStripeKey("sk_test_123")).toBe(true);
    expect(usableStripeKey("rk_live_123")).toBe(true);
    expect(usableStripeKey("pk_live_123")).toBe(false);
    expect(usableStripeKey("whsec_123")).toBe(false);
    expect(usableStripeKey(undefined)).toBe(false);
  });
});

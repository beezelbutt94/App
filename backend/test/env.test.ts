import { afterEach, describe, expect, it, vi } from "vitest";

const base = {
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40), ANTHROPIC_API_KEY: "sk-ant-test-key",
  PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20),
};

describe("env", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it("refuses a Preview API with an unrelated database", async () => {
    for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
    vi.stubEnv("VERCEL_ENV", "preview");
    const { env } = await import("../src/env.js");
    expect(() => env()).toThrow("SUPABASE_URL must target the isolated QA project");
  });

  it("resolves the public signup key alias", async () => {
    for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
    vi.stubEnv("SUPABASE_ANON_KEY", " ");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "p".repeat(32));
    const { env } = await import("../src/env.js");
    expect(env().SUPABASE_ANON_KEY).toBe("p".repeat(32));
  });

  it("rejects a whitespace-only cron secret by name", async () => {
    for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
    vi.stubEnv("CRON_SECRET", " ".repeat(24));
    const { env } = await import("../src/env.js");
    expect(() => env()).toThrow("Invalid server configuration: CRON_SECRET");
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

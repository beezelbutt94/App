import { afterEach, describe, expect, it, vi } from "vitest";

const base = {
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40), ANTHROPIC_API_KEY: "sk-ant-test-key",
  PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20),
};

describe("env", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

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

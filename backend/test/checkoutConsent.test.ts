import { beforeEach, describe, expect, it, vi } from "vitest";

const { createSession, ensureBilling, ensureCustomer, priceIdFor, rpc, from, config } = vi.hoisted(() => ({
  createSession: vi.fn(), ensureBilling: vi.fn(), ensureCustomer: vi.fn(), priceIdFor: vi.fn(),
  rpc: vi.fn(), from: vi.fn(),
  config: { PUBLIC_BASE_URL: "https://api.example.com", STRIPE_REQUIRE_TOS: "1" },
}));
vi.mock("../src/env.js", () => ({ env: () => config }));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn() }));
vi.mock("../src/billing/stripe.js", () => ({
  PLANS: { monthly: { amountCents: 2000 } }, TRIAL_DAYS: 7,
  ensureBilling, ensureCustomer, priceIdFor,
  stripe: () => ({ checkout: { sessions: { create: createSession } } }),
}));
vi.mock("../src/supabase.js", () => ({
  requireUser: async () => ({ id: "user-1", email: "user@example.com" }),
  db: () => ({ rpc, from }),
  must: (result: { data: unknown; error: unknown }) => { if (result.error) throw new Error("database unavailable"); return result.data; },
}));
import { POST } from "../api/billing/checkout.js";

const session = { id: "cs_test_fixture", url: "https://checkout.stripe.com/test-fixture" };
const request = (consent: unknown = true) => new Request("https://api.example.com/api/billing/checkout", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ plan: "monthly", locale: "en", immediate_start_consent: consent }),
});

beforeEach(() => {
  vi.clearAllMocks();
  config.STRIPE_REQUIRE_TOS = "1";
  createSession.mockReset().mockResolvedValue(session);
  ensureBilling.mockResolvedValue(undefined);
  ensureCustomer.mockResolvedValue("cus_fixture");
  priceIdFor.mockResolvedValue("price_fixture");
  rpc.mockResolvedValue({ data: true, error: null });
  from.mockReturnValue({ select: () => ({ eq: () => ({ in: async () => ({ data: [], error: null }) }) }) });
});

describe("Checkout required consent", () => {
  it("requires terms acceptance on the hosted session and retains recurring and trial information", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(createSession.mock.calls[0]![0]).toMatchObject({
      mode: "subscription", consent_collection: { terms_of_service: "required" },
      subscription_data: { trial_period_days: 7 },
      metadata: { immediate_start_consent: "true" },
    });
    expect(await response.json()).toMatchObject({ session_id: session.id, amount_eur: 20, trial_days: 7 });
  });

  it("does not retry without consent when Stripe rejects missing terms configuration", async () => {
    createSession.mockRejectedValueOnce(new Error("To use terms of service consent, set a terms of service URL in your Dashboard"));
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("billing_not_configured");
    expect(createSession).toHaveBeenCalledTimes(1);
  });

  it("blocks the legacy consent opt-out before making billing changes", async () => {
    config.STRIPE_REQUIRE_TOS = "0";
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(ensureBilling).not.toHaveBeenCalled();
    expect(ensureCustomer).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("requires immediate-start consent before calling billing services", async () => {
    const response = await POST(request(false));
    expect(response.status).toBe(400);
    expect(ensureBilling).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it.each([
    { data: null, error: { message: "database unavailable" } },
    { data: null, error: null },
  ])("does not turn an unavailable trial check into an immediate paid subscription", async (result) => {
    rpc.mockResolvedValue(result);
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("billing_unavailable");
    expect(ensureBilling).not.toHaveBeenCalled();
    expect(ensureCustomer).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("still offers the configured paid plan when trial ineligibility is confirmed", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect((await response.json()).trial_days).toBe(0);
    expect(createSession.mock.calls[0]![0].subscription_data).not.toHaveProperty("trial_period_days");
    expect(createSession.mock.calls[0]![0].consent_collection.terms_of_service).toBe("required");
  });
});

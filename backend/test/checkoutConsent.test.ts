import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createSession, retrieveSession, listSessions, expireSession, ensureBilling, ensureCustomer, priceIdFor, rpc, from, config } = vi.hoisted(() => ({
  createSession: vi.fn(), retrieveSession: vi.fn(), listSessions: vi.fn(), expireSession: vi.fn(), ensureBilling: vi.fn(), ensureCustomer: vi.fn(), priceIdFor: vi.fn(),
  rpc: vi.fn(), from: vi.fn(),
  config: { PUBLIC_BASE_URL: "https://api.example.com", STRIPE_REQUIRE_TOS: "1" },
}));
vi.mock("../src/env.js", () => ({ env: () => config }));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn() }));
vi.mock("../src/billing/stripe.js", () => ({
  PLANS: { monthly: { amountCents: 2000 }, yearly: { amountCents: 20000 } }, TRIAL_DAYS: 7,
  ensureBilling, ensureCustomer, priceIdFor,
  stripe: () => ({ checkout: { sessions: { create: createSession, retrieve: retrieveSession, list: listSessions, expire: expireSession } } }),
}));
vi.mock("../src/supabase.js", () => ({
  requireUser: async () => ({ id: "user-1", email: "user@example.com" }),
  db: () => ({ rpc, from }),
  must: (result: { data: unknown; error: unknown }) => { if (result.error) throw new Error("database unavailable"); return result.data; },
}));
import { POST } from "../api/billing/checkout.js";

const session = { id: "cs_test_fixture", url: "https://checkout.stripe.com/test-fixture", status: "open" };
const request = (consent: unknown = true, plan = "monthly") => new Request("https://api.example.com/api/billing/checkout", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ plan, locale: "en", immediate_start_consent: consent }),
});

type FakeSession = { id: string; url: string; status: string };
/**
 * Stripe's idempotency as documented: the first response for a key is stored and replayed as it was, while the
 * session itself lives on and can be expired or completed afterwards.
 */
function stripeWithReplay() {
  const live = new Map<string, FakeSession>();
  const stored = new Map<string, FakeSession>();
  createSession.mockImplementation(async (_params: unknown, options: { idempotencyKey: string }) => {
    const replayed = stored.get(options.idempotencyKey);
    if (replayed) return { ...replayed };
    const fresh = { id: `cs_${live.size + 1}`, url: `https://checkout.stripe.com/cs_${live.size + 1}`, status: "open" };
    live.set(fresh.id, fresh);
    stored.set(options.idempotencyKey, { ...fresh });
    return { ...fresh };
  });
  retrieveSession.mockImplementation(async (id: string) => ({ ...live.get(id)! }));
  listSessions.mockImplementation(async () => ({ data: [...live.values()].filter((s) => s.status === "open").map((s) => ({ ...s })) }));
  expireSession.mockImplementation(async (id: string) => { live.get(id)!.status = "expired"; return {}; });
  return live;
}

beforeEach(() => {
  vi.clearAllMocks();
  config.STRIPE_REQUIRE_TOS = "1";
  createSession.mockReset().mockResolvedValue(session);
  retrieveSession.mockReset().mockResolvedValue(session);
  listSessions.mockReset().mockResolvedValue({ data: [] });
  expireSession.mockReset().mockResolvedValue({});
  ensureBilling.mockResolvedValue(undefined);
  ensureCustomer.mockResolvedValue("cus_fixture");
  priceIdFor.mockResolvedValue("price_fixture");
  rpc.mockResolvedValue({ data: true, error: null });
  from.mockReturnValue({ select: () => ({ eq: () => ({ in: async () => ({ data: [], error: null }) }) }) });
});

describe("Checkout against duplicate subscriptions and trial farming", () => {
  it("offers a trial with cards only and keeps the session payable for 31 to 41 minutes", async () => {
    const before = Math.floor(Date.now() / 1000);
    expect((await POST(request())).status).toBe(200);
    const params = createSession.mock.calls[0]![0] as { payment_method_types?: string[]; expires_at: number };
    expect(params.payment_method_types).toEqual(["card"]);
    expect(params.expires_at - before).toBeGreaterThanOrEqual(31 * 60 - 1);
    expect(params.expires_at - before).toBeLessThanOrEqual(41 * 60 + 1);
  });

  it("leaves the payment methods open when no trial is offered", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect((await POST(request())).status).toBe(200);
    expect(createSession.mock.calls[0]![0]).not.toHaveProperty("payment_method_types");
  });

  it("expires the customer's older open sessions but not the one it returns", async () => {
    listSessions.mockResolvedValue({ data: [{ id: "cs_old_web" }, { id: session.id }, { id: "cs_old_app" }] });
    expect((await POST(request())).status).toBe(200);
    expect(listSessions).toHaveBeenCalledWith({ customer: "cus_fixture", status: "open", limit: 20 });
    expect(expireSession.mock.calls.map((c) => c[0])).toEqual(["cs_old_web", "cs_old_app"]);
  });

  it("still returns the new session when expiring the old ones fails", async () => {
    listSessions.mockRejectedValue(new Error("stripe unavailable"));
    expect((await POST(request())).status).toBe(200);
  });
});

describe("Checkout never hands back a dead session", () => {
  // One minute into a ten-minute idempotency window, so every request of a test shares it.
  const midBucket = Math.floor(1_800_000_000_000 / 600_000) * 600_000 + 60_000;
  let clock: { mockRestore(): void };
  beforeEach(() => { clock = vi.spyOn(Date, "now").mockReturnValue(midBucket); });
  afterEach(() => clock.mockRestore());
  const paid = async (plan: string) => {
    const response = await POST(request(true, plan));
    return { status: response.status, body: await response.json() as { session_id?: string; error?: { code: string } } };
  };

  it("returns a payable session after switching plan and back inside the same ten minutes", async () => {
    const live = stripeWithReplay();
    const first = await paid("monthly");
    const second = await paid("yearly");
    const third = await paid("monthly");
    expect([first.status, second.status, third.status]).toEqual([200, 200, 200]);
    expect(third.body.session_id).not.toBe(first.body.session_id);
    expect(live.get(third.body.session_id!)!.status).toBe("open");
    expect([...live.values()].filter((s) => s.status === "open")).toHaveLength(1);
  });

  it("keeps a double tap on one session, also after that session replaced a dead one", async () => {
    const live = stripeWithReplay();
    await paid("monthly");
    await paid("yearly");
    const third = await paid("monthly");
    const again = await paid("monthly");
    expect(again.body.session_id).toBe(third.body.session_id);
    expect(live.get(again.body.session_id!)!.status).toBe("open");
  });

  it("refuses to sell again when the replayed session was already paid", async () => {
    const live = stripeWithReplay();
    const first = await paid("monthly");
    live.get(first.body.session_id!)!.status = "complete";
    const second = await paid("monthly");
    expect(second.status).toBe(409);
    expect(second.body.error?.code).toBe("already_subscribed");
    expect(live.size).toBe(1);
  });

  it("gives up with a temporary error instead of looping when every session comes back dead", async () => {
    createSession.mockResolvedValue(session);
    retrieveSession.mockResolvedValue({ ...session, status: "expired" });
    const response = await paid("monthly");
    expect(response.status).toBe(503);
    expect(response.body.error?.code).toBe("billing_unavailable");
    expect(createSession).toHaveBeenCalledTimes(5);
    expect(expireSession).not.toHaveBeenCalled();
  });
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

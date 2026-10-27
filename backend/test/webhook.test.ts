import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-ins for Supabase (stripe_events only) and Stripe.
const events = new Map<string, { id: string; type: string; processed_at: string | null; error: string | null }>();
const sync = vi.fn(async () => {});

vi.mock("../src/env.js", () => ({ env: () => ({ STRIPE_WEBHOOK_SECRET: "whsec_test" }) }));
vi.mock("../src/billing/stripe.js", () => ({
  syncSubscription: (...args: unknown[]) => sync(...(args as [])),
  stripe: () => ({
    webhooks: {
      constructEventAsync: async (raw: string, sig: string) => {
        if (sig !== "valid") throw new Error("bad signature");
        return JSON.parse(raw);
      },
    },
  }),
}));
vi.mock("../src/supabase.js", () => {
  const table = () => {
    let filterId: string | null = null;
    let pendingUpdate: Record<string, unknown> | null = null;
    const api = {
      upsert(row: { id: string; type: string }) {
        const isNew = !events.has(row.id);
        if (isNew) events.set(row.id, { ...row, processed_at: null, error: null });
        return { select: async () => ({ data: isNew ? [{ id: row.id }] : [], error: null }) };
      },
      select() { return api; },
      update(values: Record<string, unknown>) { pendingUpdate = values; return api; },
      eq(_col: string, value: string) {
        filterId = value;
        if (pendingUpdate) {
          const row = events.get(filterId);
          if (row) Object.assign(row, pendingUpdate);
          pendingUpdate = null;
          return Promise.resolve({ data: null, error: null });
        }
        return api;
      },
      async single() { return { data: events.get(filterId ?? "") ?? null, error: null }; },
    };
    return api;
  };
  return { db: () => ({ from: () => table() }) };
});

const { POST } = await import("../api/stripe/webhook.js");

const delivery = (event: object, signature = "valid") =>
  new Request("https://x/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": signature }, body: JSON.stringify(event) });

const updated = { id: "evt_1", type: "customer.subscription.updated", created: 1, data: { object: { id: "sub_1" } } };

describe("Stripe webhook idempotency", () => {
  beforeEach(() => {
    events.clear();
    sync.mockClear();
  });

  it("rejects bad signatures", async () => {
    expect((await POST(delivery(updated, "forged"))).status).toBe(400);
    expect(sync).not.toHaveBeenCalled();
  });

  it("processes an event once even when Stripe delivers it twice", async () => {
    const first = await POST(delivery(updated));
    const second = await POST(delivery(updated));
    expect(first.status).toBe(200);
    expect(await second.json()).toEqual({ received: true, duplicate: true });
    expect(sync).toHaveBeenCalledTimes(1);
    expect(events.get("evt_1")?.processed_at).not.toBeNull();
  });

  it("retries an event whose first processing failed", async () => {
    sync.mockRejectedValueOnce(new Error("db down"));
    expect((await POST(delivery(updated))).status).toBe(500);
    expect((await POST(delivery(updated))).status).toBe(200);
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it("passes the paid-at time from invoice.paid", async () => {
    await POST(delivery({ id: "evt_2", type: "invoice.paid", created: 5,
      data: { object: { status_transitions: { paid_at: 1700000000 }, parent: { subscription_details: { subscription: "sub_9" } } } } }));
    expect(sync).toHaveBeenCalledWith("sub_9", 1700000000);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  processEvent, REFUND_WINDOW_MS, type Store, type StripeApi, type StripeInvoice, type StripeSubscription, type SubscriptionRow,
} from "../../supabase/functions/stripe-webhook/logic.ts";

const NOW = Date.parse("2026-11-02T12:00:00Z");
const PAID_AT = (NOW - 3600_000) / 1000; // paid one hour ago

function makeSub(over: Partial<StripeSubscription> = {}): StripeSubscription {
  return {
    id: "sub_1", customer: "cus_1", status: "active", created: PAID_AT, canceled_at: null, cancel_at_period_end: false,
    metadata: { user_id: "user-1" }, latest_invoice: "in_1",
    items: { data: [{ price: { lookup_key: "koshiyam_monthly" }, current_period_start: PAID_AT, current_period_end: PAID_AT + 30 * 86400 }] },
    ...over,
  };
}

let sub: StripeSubscription;
let rows: Map<string, SubscriptionRow>;
let events: Map<string, { processed: boolean }>;
let claims: Map<string, string>; // hash -> user
let invoice: StripeInvoice;
const refunds = vi.fn(async (_params: Record<string, unknown>, _opts: { idempotencyKey: string }) => ({ id: "re_1", amount: 2000 }));
const cancels = vi.fn(async () => ({}));
const updates = vi.fn(async (_id: string, _params: Record<string, unknown>, _opts: { idempotencyKey: string }) => ({}));

const stripe: StripeApi = {
  subscriptions: { retrieve: async () => sub, update: updates, cancel: cancels },
  paymentMethods: { retrieve: async () => ({ card: { fingerprint: "fp_card_1" } }) },
  invoices: { retrieve: async (id) => ({ ...invoice, id }) },
  invoicePayments: { list: async () => ({ data: [{ status: "paid", payment: { type: "payment_intent", payment_intent: "pi_1" } }] }) },
  refunds: { create: refunds },
};
const store: Store = {
  async recordEvent(id) {
    const e = events.get(id);
    if (!e) { events.set(id, { processed: false }); return "new"; }
    return e.processed ? "processed" : "retry";
  },
  async markEvent(id, error) { if (!error) events.get(id)!.processed = true; },
  async userForCustomer() { return "user-1"; },
  async getSubscription(id) { return rows.get(id) ?? null; },
  async upsertSubscription(row) { rows.set(row.stripe_subscription_id, row); },
  async claimTrial(userId, cardHash, deviceHash) {
    const hashes = [cardHash, deviceHash].filter((h): h is string => !!h);
    if (hashes.some((h) => claims.has(h) && claims.get(h) !== userId)) return false;
    for (const h of hashes) claims.set(h, userId);
    return true;
  },
};

const evt = (id: string, type: string, object: Record<string, unknown>) => ({ id, type, created: PAID_AT, data: { object } });
const paid = evt("evt_paid", "invoice.paid", {
  id: "in_1", billing_reason: "subscription_create", status: "paid", amount_paid: 2000, status_transitions: { paid_at: PAID_AT },
  parent: { subscription_details: { subscription: "sub_1" } },
});

describe("stripe-webhook edge function logic", () => {
  beforeEach(() => {
    sub = makeSub();
    rows = new Map();
    events = new Map();
    claims = new Map();
    invoice = { id: "in_1", billing_reason: "subscription_create", status: "paid", amount_paid: 2000, status_transitions: { paid_at: PAID_AT } };
    refunds.mockClear();
    cancels.mockClear();
    updates.mockClear();
  });

  it("requests a retry if the processed marker fails and deduplicates after recovery", async () => {
    let fail = true;
    const unreliable: Store = {
      ...store,
      async markEvent(id, error) {
        if (fail && error === null) {
          fail = false;
          throw new Error("storage interrupted");
        }
        await store.markEvent(id, error);
      },
    };
    expect((await processEvent(stripe, unreliable, paid, NOW)).status).toBe(500);
    expect((await processEvent(stripe, unreliable, paid, NOW)).status).toBe(200);
    expect((await processEvent(stripe, unreliable, paid, NOW)).body).toMatchObject({ duplicate: true });
    expect(rows.size).toBe(1);
  });

  it("records the initial payment and plan", async () => {
    await processEvent(stripe, store, paid, NOW);
    const row = rows.get("sub_1")!;
    expect(row).toMatchObject({ plan: "monthly", status: "active", initial_invoice_id: "in_1" });
    expect(Date.parse(row.initial_paid_at!)).toBe(PAID_AT * 1000);
  });

  it("refunds in full and revokes access when cancelled within 48 h of the initial payment", async () => {
    await processEvent(stripe, store, paid, NOW);
    sub = makeSub({ cancel_at_period_end: true });
    await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), NOW);
    expect(refunds).toHaveBeenCalledTimes(1);
    expect(refunds.mock.calls[0]![1]).toEqual({ idempotencyKey: "refund-in_1" });
    expect(cancels).toHaveBeenCalledTimes(1);
    const row = rows.get("sub_1")!;
    expect(row.status).toBe("canceled");
    expect(row.refunded_at).not.toBeNull();
    expect(Date.parse(row.current_period_end!)).toBeLessThanOrEqual(NOW);
  });

  it("never refunds twice: replays and the follow-up deleted event are no-ops", async () => {
    await processEvent(stripe, store, paid, NOW);
    sub = makeSub({ cancel_at_period_end: true });
    const cancel = evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" });
    await processEvent(stripe, store, cancel, NOW);
    expect(await processEvent(stripe, store, cancel, NOW)).toEqual({ status: 200, body: { received: true, duplicate: true } });
    sub = makeSub({ status: "canceled", canceled_at: NOW / 1000 });
    await processEvent(stripe, store, evt("evt_deleted", "customer.subscription.deleted", { id: "sub_1" }), NOW);
    expect(refunds).toHaveBeenCalledTimes(1);
  });

  it("does not refund after the 48 h window; access continues to period end", async () => {
    await processEvent(stripe, store, paid, NOW);
    sub = makeSub({ cancel_at_period_end: true });
    const later = PAID_AT * 1000 + REFUND_WINDOW_MS + 60_000;
    await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), later);
    expect(refunds).not.toHaveBeenCalled();
    expect(rows.get("sub_1")).toMatchObject({ status: "active", cancel_at_period_end: true });
  });

  it("falls back to Stripe when invoice.paid was never received", async () => {
    sub = makeSub({ cancel_at_period_end: true });
    await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), NOW);
    expect(refunds).toHaveBeenCalledTimes(1);
  });

  it("marks a failed event for retry and succeeds on redelivery", async () => {
    const broken: Store = { ...store, upsertSubscription: vi.fn().mockRejectedValueOnce(new Error("db down")) };
    expect((await processEvent(stripe, broken, paid, NOW)).status).toBe(500);
    expect((await processEvent(stripe, store, paid, NOW)).status).toBe(200);
  });

  describe("7-day free trial", () => {
    const TRIAL_START = PAID_AT - 7 * 86400; // trial began a week ago; the first charge was an hour ago
    const trialing = () => makeSub({
      status: "trialing", created: TRIAL_START, trial_end: PAID_AT, default_payment_method: "pm_1",
      metadata: { user_id: "user-1", device_hash: "a".repeat(64) },
    });
    const zeroInvoice = evt("evt_trial_inv", "invoice.paid", {
      id: "in_0", billing_reason: "subscription_create", status: "paid", amount_paid: 0,
      status_transitions: { paid_at: TRIAL_START }, parent: { subscription_details: { subscription: "sub_1" } },
    });
    const firstCharge = evt("evt_day8", "invoice.paid", {
      id: "in_8", billing_reason: "subscription_cycle", status: "paid", amount_paid: 2000,
      status_transitions: { paid_at: PAID_AT }, parent: { subscription_details: { subscription: "sub_1" } },
    });

    it("starts the 48 h window at the first real charge, not at the €0 trial invoice", async () => {
      sub = trialing();
      await processEvent(stripe, store, zeroInvoice, TRIAL_START * 1000);
      expect(rows.get("sub_1")).toMatchObject({ status: "trialing", initial_invoice_id: null });
      expect(Date.parse(rows.get("sub_1")!.trial_end!)).toBe(PAID_AT * 1000);

      sub = makeSub({ trial_end: PAID_AT });
      await processEvent(stripe, store, firstCharge, NOW);
      expect(rows.get("sub_1")).toMatchObject({ initial_invoice_id: "in_8" });

      sub = makeSub({ trial_end: PAID_AT, cancel_at_period_end: true });
      await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), NOW);
      expect(refunds).toHaveBeenCalledTimes(1);
      expect(refunds.mock.calls[0]![1]).toEqual({ idempotencyKey: "refund-in_8" });
    });

    it("cancelling during the trial refunds nothing (there was no charge)", async () => {
      sub = trialing();
      invoice = { id: "in_0", billing_reason: "subscription_create", status: "paid", amount_paid: 0, status_transitions: { paid_at: TRIAL_START } };
      await processEvent(stripe, store, zeroInvoice, TRIAL_START * 1000);
      sub = { ...trialing(), cancel_at_period_end: true };
      await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), TRIAL_START * 1000 + 3600_000);
      expect(refunds).not.toHaveBeenCalled();
      expect(cancels).not.toHaveBeenCalled();
      expect(rows.get("sub_1")).toMatchObject({ status: "trialing", cancel_at_period_end: true });
    });

    it("claims the trial once and ends a second trial on the same card immediately", async () => {
      sub = trialing();
      await processEvent(stripe, store, evt("evt_created_1", "customer.subscription.created", { id: "sub_1" }), NOW);
      expect(updates).not.toHaveBeenCalled();
      expect(claims.size).toBe(2); // card + device

      sub = { ...trialing(), id: "sub_2", metadata: { user_id: "user-2" } }; // new account, same card, no device hash
      await processEvent(stripe, store, evt("evt_created_2", "customer.subscription.created", { id: "sub_2" }), NOW);
      expect(updates).toHaveBeenCalledTimes(1);
      expect(updates.mock.calls[0]!.slice(0, 3)).toEqual(["sub_2", { trial_end: "now", proration_behavior: "none" }, { idempotencyKey: "end-trial-sub_2" }]);
    });

    it("trial_will_end refreshes the stored trial end", async () => {
      sub = { ...trialing(), trial_end: PAID_AT + 86400 }; // trial was extended by a day
      await processEvent(stripe, store, evt("evt_will_end", "customer.subscription.trial_will_end", { id: "sub_1" }), NOW);
      expect(Date.parse(rows.get("sub_1")!.trial_end!)).toBe((PAID_AT + 86400) * 1000);
    });

    it("a replayed subscription.created does not treat the user's own claim as reuse", async () => {
      sub = trialing();
      await processEvent(stripe, store, evt("evt_created_1", "customer.subscription.created", { id: "sub_1" }), NOW);
      events.clear(); // simulate redelivery after a lost acknowledgement
      await processEvent(stripe, store, evt("evt_created_1", "customer.subscription.created", { id: "sub_1" }), NOW);
      expect(updates).not.toHaveBeenCalled();
    });
  });
});

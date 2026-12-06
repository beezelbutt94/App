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
// Stripe's rule for idempotent requests: a reused key must carry the parameters it was first used with.
let refundRequests: Map<string, string>;
const refunds = vi.fn(async (params: Record<string, unknown>, opts: { idempotencyKey: string }) => {
  const body = JSON.stringify(params);
  const first = refundRequests.get(opts.idempotencyKey);
  if (first !== undefined && first !== body) {
    throw Object.assign(new Error("Keys for idempotent requests can only be used with the same parameters they were first used with."),
      { type: "StripeIdempotencyError" });
  }
  refundRequests.set(opts.idempotencyKey, body);
  return { id: "re_1", amount: 2000 };
});
const cancels = vi.fn(async () => ({}));
const updates = vi.fn(async (_id: string, _params: Record<string, unknown>, _opts: { idempotencyKey: string }) => ({}));

let paidInvoices: StripeInvoice[]; // what Stripe lists as the subscription's paid invoices
let users: Set<string>; // accounts that still exist
let otherSubs: Map<string, StripeSubscription>; // other subscriptions Stripe knows, by id
let card: { fingerprint?: string | null } | null; // the default payment method's card (null: not a card)
let cardPayment: boolean; // whether the invoice was paid by a card payment Stripe can refund
const stripe: StripeApi = {
  subscriptions: { retrieve: async (id) => otherSubs.get(id) ?? sub, update: updates, cancel: cancels },
  paymentMethods: { retrieve: async () => ({ card }) },
  customers: { retrieve: async () => ({ invoice_settings: { default_payment_method: null } }) },
  invoices: { retrieve: async (id) => ({ ...invoice, id }), list: async () => ({ data: paidInvoices }) },
  invoicePayments: { list: async () => ({ data: cardPayment ? [{ status: "paid", payment: { type: "payment_intent", payment_intent: "pi_1" } }] : [] }) },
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
  async userExists(userId) { return users.has(userId); },
  async liveSubscriptions(userId) {
    return [...rows.values()].filter((r) => r.user_id === userId && ["active", "trialing", "past_due"].includes(r.status))
      .map((r) => r.stripe_subscription_id);
  },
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
    users = new Set(["user-1", "user-2"]);
    paidInvoices = [];
    otherSubs = new Map();
    card = { fingerprint: "fp_card_1" };
    cardPayment = true;
    refundRequests = new Map();
    invoice = { id: "in_1", billing_reason: "subscription_create", status: "paid", amount_paid: 2000, status_transitions: { paid_at: PAID_AT } };
    refunds.mockClear();
    cancels.mockClear();
    updates.mockClear();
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

  describe("audit regressions", () => {
    const paidInvoice = (id: string, paidAt: number, amount: number, reason = "subscription_create"): StripeInvoice =>
      ({ id, billing_reason: reason, status: "paid", amount_paid: amount, status_transitions: { paid_at: paidAt } });

    it("measures the 48 h window at the cancellation, so a delayed or retried delivery still refunds", async () => {
      await processEvent(stripe, store, paid, NOW);
      const cancelledAt = PAID_AT + 47 * 3600; // cancelled 47 h after paying
      sub = makeSub({ cancel_at_period_end: true, canceled_at: cancelledAt });
      const processedAt = PAID_AT * 1000 + 49 * 3600_000; // first delivery failed; the retry lands at 49 h
      await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), processedAt);
      expect(refunds).toHaveBeenCalledTimes(1);
      expect(rows.get("sub_1")).toMatchObject({ status: "canceled" });
    });

    it("does not refund a cancellation requested after the window, however early it is processed", async () => {
      await processEvent(stripe, store, paid, NOW);
      sub = makeSub({ cancel_at_period_end: true, canceled_at: PAID_AT + 49 * 3600 });
      await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), PAID_AT * 1000 + 49 * 3600_000);
      expect(refunds).not.toHaveBeenCalled();
    });

    it("refunds within 48 h after the account was deleted, and acknowledges instead of failing on the missing user", async () => {
      await processEvent(stripe, store, paid, NOW);
      users.delete("user-1"); // the account deletion removed the profile; its rows cascade away
      rows.clear();
      paidInvoices = [paidInvoice("in_1", PAID_AT, 2000)];
      sub = makeSub({ status: "canceled", canceled_at: NOW / 1000 });
      const result = await processEvent(stripe, store, evt("evt_deleted", "customer.subscription.deleted", { id: "sub_1" }), NOW);
      expect(result.status).toBe(200);
      expect(refunds).toHaveBeenCalledTimes(1);
      expect(refunds.mock.calls[0]![1]).toEqual({ idempotencyKey: "refund-in_1" });
      expect(rows.size).toBe(0);
    });

    it("treats an already refunded charge as refunded instead of failing every retry", async () => {
      users.delete("user-1");
      paidInvoices = [paidInvoice("in_1", PAID_AT, 2000)];
      sub = makeSub({ status: "canceled", canceled_at: NOW / 1000 });
      refunds.mockRejectedValueOnce(Object.assign(new Error("Charge has already been refunded."), { code: "charge_already_refunded" }));
      expect((await processEvent(stripe, store, evt("evt_deleted", "customer.subscription.deleted", { id: "sub_1" }), NOW)).status).toBe(200);
    });

    it("sends the same refund request whichever rule refunds an invoice, so a shared key is never rejected", async () => {
      // The duplicate rule refunds first, then (its row lost, as after a failed write) the 48-hour rule reaches the same invoice.
      const older = makeSub({ id: "sub_old", created: PAID_AT - 86400 });
      otherSubs.set("sub_old", older);
      rows.set("sub_old", { user_id: "user-1", stripe_subscription_id: "sub_old", stripe_customer_id: "cus_1", plan: "monthly",
        status: "active", current_period_start: null, current_period_end: null, cancel_at_period_end: false, latest_invoice_id: null,
        latest_paid_at: null, initial_invoice_id: null, initial_paid_at: null, refunded_at: null, trial_end: null,
        trial_reminder_sent_at: null, stripe_updated_at: new Date(NOW).toISOString() });
      sub = makeSub({ id: "sub_new", created: PAID_AT });
      paidInvoices = [paidInvoice("in_new", PAID_AT, 20000)];
      await processEvent(stripe, store, evt("evt_dup", "customer.subscription.created", { id: "sub_new" }), NOW);
      rows.set("sub_new", { ...rows.get("sub_new")!, refunded_at: null });
      sub = makeSub({ id: "sub_new", created: PAID_AT, status: "canceled", canceled_at: NOW / 1000 });
      const result = await processEvent(stripe, store, evt("evt_dup_deleted", "customer.subscription.deleted", { id: "sub_new" }), NOW);
      expect(result.status).toBe(200);
      expect(refunds.mock.calls.map((c) => c[1].idempotencyKey)).toEqual(["refund-in_new", "refund-in_new"]);
      expect(refunds.mock.calls[0]![0]).toEqual(refunds.mock.calls[1]![0]);
      expect(rows.get("sub_new")!.refunded_at).not.toBeNull();
    });

    it("leaves the subscription running when the initial invoice has no card payment to refund", async () => {
      await processEvent(stripe, store, paid, NOW);
      cardPayment = false; // settled outside the card flow: there is nothing Stripe can send back
      sub = makeSub({ cancel_at_period_end: true });
      const result = await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), NOW);
      expect(result.status).toBe(200);
      expect(refunds).not.toHaveBeenCalled();
      expect(cancels).not.toHaveBeenCalled();
      expect(rows.get("sub_1")).toMatchObject({ status: "active", cancel_at_period_end: true, refunded_at: null });
    });

    it("refunds a plan change paid within the window together with the initial payment", async () => {
      await processEvent(stripe, store, paid, NOW);
      paidInvoices = [paidInvoice("in_1", PAID_AT, 800), paidInvoice("in_upgrade", PAID_AT + 1800, 20000, "subscription_update")];
      sub = makeSub({ cancel_at_period_end: true, canceled_at: NOW / 1000 });
      await processEvent(stripe, store, evt("evt_cancel", "customer.subscription.updated", { id: "sub_1" }), NOW);
      expect(refunds.mock.calls.map((c) => c[1].idempotencyKey)).toEqual(["refund-in_1", "refund-in_upgrade"]);
    });

    it("cancels and refunds a second live subscription, and keeps the older one", async () => {
      const older = makeSub({ id: "sub_old", created: PAID_AT - 86400 });
      otherSubs.set("sub_old", older);
      rows.set("sub_old", { user_id: "user-1", stripe_subscription_id: "sub_old", stripe_customer_id: "cus_1", plan: "monthly",
        status: "active", current_period_start: null, current_period_end: null, cancel_at_period_end: false, latest_invoice_id: null,
        latest_paid_at: null, initial_invoice_id: null, initial_paid_at: null, refunded_at: null, trial_end: null,
        trial_reminder_sent_at: null, stripe_updated_at: new Date(NOW).toISOString() });
      sub = makeSub({ id: "sub_new", created: PAID_AT });
      paidInvoices = [paidInvoice("in_new", PAID_AT, 20000)];
      await processEvent(stripe, store, evt("evt_dup", "customer.subscription.created", { id: "sub_new" }), NOW);
      expect(cancels).toHaveBeenCalledWith("sub_new", { prorate: false, invoice_now: false }, { idempotencyKey: "cancel-duplicate-sub_new" });
      expect(refunds.mock.calls.map((c) => c[1].idempotencyKey)).toEqual(["refund-in_new"]);

      // The duplicate's own "deleted" event follows: it is already refunded, so Stripe is not asked again.
      expect(rows.get("sub_new")!.refunded_at).not.toBeNull();
      sub = makeSub({ id: "sub_new", created: PAID_AT, status: "canceled", canceled_at: NOW / 1000 });
      const deleted = await processEvent(stripe, store, evt("evt_dup_deleted", "customer.subscription.deleted", { id: "sub_new" }), NOW);
      expect(deleted.status).toBe(200);
      expect(refunds).toHaveBeenCalledTimes(1);
      expect(rows.get("sub_new")).toMatchObject({ status: "canceled" });

      // The older subscription's own events never cancel it.
      cancels.mockClear();
      sub = older;
      otherSubs.set("sub_new", makeSub({ id: "sub_new", created: PAID_AT }));
      await processEvent(stripe, store, evt("evt_old", "customer.subscription.updated", { id: "sub_old" }), NOW);
      expect(cancels).not.toHaveBeenCalled();
    });

    it("ends a trial at once when the payment method has no card fingerprint", async () => {
      card = null; // Link, SEPA Direct Debit or PayPal
      sub = makeSub({ status: "trialing", trial_end: PAID_AT + 7 * 86400, default_payment_method: "pm_link" });
      await processEvent(stripe, store, evt("evt_created", "customer.subscription.created", { id: "sub_1" }), NOW);
      expect(updates).toHaveBeenCalledWith("sub_1", { trial_end: "now", proration_behavior: "none" }, { idempotencyKey: "end-trial-sub_1" });
      expect(claims.size).toBe(0);
    });
  });
});

/**
 * Stripe webhook logic, free of runtime-specific imports so it runs in the Supabase Edge
 * Function (Deno) and in the backend's vitest suite (Node) unchanged.
 *
 * Guarantees:
 *  - Idempotency: every event id is recorded once; a replay of a processed event is a no-op.
 *  - Convergence: subscription rows are re-read from Stripe (never trusted from the payload), so
 *    duplicate, delayed or out-of-order deliveries all end in the same state.
 *  - 48-hour guarantee: a cancellation from ANY channel (app, Stripe customer portal, account
 *    deletion) within 48 h of the INITIAL payment refunds that payment in full and ends premium
 *    access immediately. Refund and cancel calls carry idempotency keys, so they happen once.
 *    The initial payment is the first invoice that actually charged money: with the 7-day free
 *    trial that is the day-8 invoice, not the €0 invoice created when the trial starts.
 *    The window is measured at the moment of cancellation (Stripe's canceled_at), not when the
 *    event is processed, so a delayed or retried delivery cannot lose the refund. Access ends at
 *    once, so any further payment on the subscription since the initial one (a plan change in the
 *    portal) is refunded with it.
 *  - Deleted accounts: once the account is gone the subscription can no longer be stored; the
 *    guarantee is still applied from Stripe's own data and the event is acknowledged.
 *  - One live subscription per person: a second one (an old Checkout tab completed later) is
 *    cancelled at once and everything it charged is refunded; the older subscription is kept.
 *  - One trial per person: a new trial is claimed against the card fingerprint and the device; if
 *    either already had a trial on another account, or no card fingerprint can be read (a payment
 *    method that is not a card), the trial ends immediately and billing starts.
 */

export const REFUND_WINDOW_MS = 48 * 3600 * 1000;

const LOOKUP_KEYS: Record<string, "weekly" | "monthly" | "yearly"> = {
  koshiyam_weekly: "weekly",
  koshiyam_monthly: "monthly",
  koshiyam_yearly: "yearly",
};

// Minimal structural types for the Stripe objects and calls we use.
export interface StripeSubscription {
  id: string;
  customer: string | { id: string };
  status: string;
  created: number;
  canceled_at: number | null;
  cancel_at_period_end: boolean;
  metadata: Record<string, string> | null;
  latest_invoice: string | { id: string } | null;
  trial_end?: number | null;
  default_payment_method?: string | { id: string } | null;
  items: { data: { price: { lookup_key: string | null }; current_period_start: number; current_period_end: number }[] };
}

export interface StripeInvoice {
  id: string;
  billing_reason: string | null;
  status: string | null;
  amount_paid?: number;
  created?: number;
  status_transitions?: { paid_at: number | null } | null;
  parent?: { subscription_details?: { subscription: string | { id: string } | null } | null } | null;
}

export interface StripeEvent {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> };
}

export interface StripeApi {
  subscriptions: {
    retrieve(id: string): Promise<StripeSubscription>;
    update(id: string, params: Record<string, unknown>, opts: { idempotencyKey: string }): Promise<unknown>;
    cancel(id: string, params: Record<string, unknown>, opts: { idempotencyKey: string }): Promise<unknown>;
  };
  paymentMethods: { retrieve(id: string): Promise<{ card?: { fingerprint?: string | null } | null }> };
  customers: {
    retrieve(id: string): Promise<{ deleted?: boolean; invoice_settings?: { default_payment_method?: string | { id: string } | null } | null }>;
  };
  invoices: {
    retrieve(id: string): Promise<StripeInvoice>;
    list(params: { subscription: string; status: "paid"; limit: number }): Promise<{ data: StripeInvoice[] }>;
  };
  invoicePayments: {
    list(params: { invoice: string; limit: number }): Promise<{
      data: { status: string; payment: { type: string; payment_intent?: string | { id: string } | null } }[];
    }>;
  };
  refunds: {
    create(params: Record<string, unknown>, opts: { idempotencyKey: string }): Promise<{ id: string; amount: number }>;
  };
}

export interface SubscriptionRow {
  user_id: string;
  stripe_subscription_id: string;
  stripe_customer_id: string;
  plan: "weekly" | "monthly" | "yearly";
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  latest_invoice_id: string | null;
  latest_paid_at: string | null;
  initial_invoice_id: string | null;
  initial_paid_at: string | null;
  refunded_at: string | null;
  trial_end: string | null;
  trial_reminder_sent_at: string | null;
  stripe_updated_at: string;
}

export interface Store {
  /** Insert the event id; "new" if inserted, "processed" if it was already handled, "retry" otherwise. */
  recordEvent(id: string, type: string): Promise<"new" | "processed" | "retry">;
  markEvent(id: string, error: string | null): Promise<void>;
  userForCustomer(customerId: string): Promise<string | null>;
  /** Whether the account still exists (it is gone after account deletion; its rows cascade away). */
  userExists(userId: string): Promise<boolean>;
  /** Stripe subscription ids of the user's subscriptions stored as active, trialing or past_due. */
  liveSubscriptions(userId: string): Promise<string[]>;
  getSubscription(subscriptionId: string): Promise<SubscriptionRow | null>;
  upsertSubscription(row: SubscriptionRow): Promise<void>;
  /** Record a trial; false if the card or device already had one on another account. */
  claimTrial(userId: string, cardHash: string | null, deviceHash: string | null): Promise<boolean>;
}

const idOf = (ref: string | { id: string } | null | undefined): string | null =>
  ref == null ? null : typeof ref === "string" ? ref : ref.id;
const iso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);

export async function syncSubscription(
  stripe: StripeApi,
  store: Store,
  subscriptionId: string,
  paid?: { invoiceId: string; paidAt: number; amountPaid: number },
): Promise<{ sub: StripeSubscription; row: SubscriptionRow; stored: boolean }> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId = idOf(sub.customer)!;
  const userId = sub.metadata?.user_id || (await store.userForCustomer(customerId));
  if (!userId) throw new Error(`no user for Stripe customer ${customerId}`);
  // After account deletion the row cannot be stored (its user is gone); the caller still applies the guarantee.
  const stored = await store.userExists(userId);
  const existing = stored ? await store.getSubscription(sub.id) : null;
  const item = sub.items.data[0];
  // The first invoice that charged money starts the 48-hour window (a trial's €0 invoice does not).
  const initial = !!paid && paid.amountPaid > 0 && !existing?.initial_invoice_id;
  const row: SubscriptionRow = {
    user_id: userId,
    stripe_subscription_id: sub.id,
    stripe_customer_id: customerId,
    plan: LOOKUP_KEYS[item?.price.lookup_key ?? ""] ?? existing?.plan ?? "monthly",
    status: sub.status,
    current_period_start: iso(item?.current_period_start),
    current_period_end: iso(item?.current_period_end),
    cancel_at_period_end: sub.cancel_at_period_end,
    latest_invoice_id: idOf(sub.latest_invoice),
    latest_paid_at: paid ? iso(paid.paidAt) : existing?.latest_paid_at ?? null,
    initial_invoice_id: initial ? paid!.invoiceId : existing?.initial_invoice_id ?? null,
    initial_paid_at: initial ? iso(paid!.paidAt) : existing?.initial_paid_at ?? null,
    refunded_at: existing?.refunded_at ?? null,
    trial_end: iso(sub.trial_end),
    trial_reminder_sent_at: existing?.trial_reminder_sent_at ?? null,
    stripe_updated_at: new Date(Math.max(sub.created, item?.current_period_start ?? 0, sub.canceled_at ?? 0) * 1000).toISOString(),
  };
  if (stored) await store.upsertSubscription(row);
  return { sub, row, stored };
}

const paidAtMs = (invoice: StripeInvoice) => (invoice.status_transitions?.paid_at ?? 0) * 1000;
const charged = (invoice: StripeInvoice) => invoice.status === "paid" && !!invoice.amount_paid && invoice.amount_paid > 0 &&
  !!invoice.status_transitions?.paid_at;

/** The subscription's paid invoices that charged money, oldest payment first. */
async function chargedInvoices(stripe: StripeApi, sub: StripeSubscription): Promise<StripeInvoice[]> {
  const listed = await stripe.invoices.list({ subscription: sub.id, status: "paid", limit: 100 });
  return listed.data.filter(charged).sort((a, b) => paidAtMs(a) - paidAtMs(b) || a.id.localeCompare(b.id));
}

/** The initial payment's invoice and time, from our row or (if invoice.paid was missed) from Stripe. */
async function initialPayment(stripe: StripeApi, row: SubscriptionRow, sub: StripeSubscription) {
  if (row.initial_invoice_id && row.initial_paid_at) {
    return { invoiceId: row.initial_invoice_id, paidAt: Date.parse(row.initial_paid_at) };
  }
  // The first invoice that charged money: the subscription_create invoice, or after a trial the first cycle invoice.
  const first = (await chargedInvoices(stripe, sub))[0];
  if (first) return { invoiceId: first.id, paidAt: paidAtMs(first) };
  const latest = idOf(sub.latest_invoice);
  if (!latest) return null;
  const invoice = await stripe.invoices.retrieve(latest);
  if (!charged(invoice)) return null;
  const paidAt = invoice.status_transitions!.paid_at!;
  const afterTrial = invoice.billing_reason === "subscription_cycle" && !!sub.trial_end &&
    Math.abs((invoice.created ?? paidAt) - sub.trial_end) < 2 * 86400;
  if (invoice.billing_reason !== "subscription_create" && !afterTrial) return null;
  return { invoiceId: invoice.id, paidAt: paidAt * 1000 };
}

/** Stripe refuses a second refund of a fully refunded charge; that charge is already back with the customer. */
const alreadyRefunded = (err: unknown) => {
  const code = (err as { code?: string; raw?: { code?: string } } | null)?.code ??
    (err as { raw?: { code?: string } } | null)?.raw?.code;
  return code === "charge_already_refunded";
};

/**
 * Refund one paid invoice in full, once. Every path that refunds an invoice shares the key AND sends the same request:
 * Stripe rejects a reused key whose parameters differ, which would fail the webhook on every retry.
 * Returns the cents refunded now (0 when the charge was already refunded), or null when the invoice has no card
 * payment to refund.
 */
async function refundInvoice(stripe: StripeApi, invoiceId: string, userId: string): Promise<number | null> {
  const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 10 });
  const paid = payments.data.find((p) => p.status === "paid" && p.payment.type === "payment_intent");
  const paymentIntent = idOf(paid?.payment.payment_intent);
  if (!paymentIntent) return null;
  try {
    const refund = await stripe.refunds.create(
      { payment_intent: paymentIntent, reason: "requested_by_customer", metadata: { user_id: userId } },
      { idempotencyKey: `refund-${invoiceId}` },
    );
    return refund.amount;
  } catch (err) {
    if (alreadyRefunded(err)) return 0;
    throw err;
  }
}

export type RefundOutcome = "refunded" | "outside_window" | "not_cancelled" | "already_refunded" | "no_payment";

/** Apply the 48-hour guarantee after a subscription change. */
export async function applyRefundWindow(
  stripe: StripeApi,
  store: Store,
  sub: StripeSubscription,
  row: SubscriptionRow,
  now: number,
  stored = true,
): Promise<RefundOutcome> {
  const cancelled = sub.cancel_at_period_end || sub.status === "canceled";
  if (!cancelled) return "not_cancelled";
  if (row.refunded_at) return "already_refunded";
  const initial = await initialPayment(stripe, row, sub);
  if (!initial) return "no_payment";
  // When the customer cancelled (Stripe records the time of the request), not when this event is processed.
  const cancelledAt = Math.min(now, sub.canceled_at ? sub.canceled_at * 1000 : now);
  if (cancelledAt - initial.paidAt > REFUND_WINDOW_MS) return "outside_window";

  // The initial payment and every later payment on this subscription (access ends now, so none of it is used).
  const later = (await chargedInvoices(stripe, sub)).filter((i) => i.id !== initial.invoiceId && paidAtMs(i) >= initial.paidAt);
  for (const invoiceId of [initial.invoiceId, ...later.map((i) => i.id)]) {
    const refunded = await refundInvoice(stripe, invoiceId, row.user_id);
    // The initial payment has nothing to refund (settled outside the card flow): no money went back, so the
    // subscription is not cut short and no refund is recorded.
    if (refunded === null && invoiceId === initial.invoiceId) return "no_payment";
  }
  if (sub.status !== "canceled") {
    await stripe.subscriptions.cancel(sub.id, { prorate: false, invoice_now: false }, { idempotencyKey: `cancel-now-${sub.id}` });
  }
  if (!stored) return "refunded";
  await store.upsertSubscription({
    ...row,
    status: "canceled",
    cancel_at_period_end: false,
    current_period_end: new Date(now).toISOString(), // premium access ends now
    initial_invoice_id: initial.invoiceId,
    initial_paid_at: new Date(initial.paidAt).toISOString(),
    refunded_at: new Date(now).toISOString(),
  });
  return "refunded";
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Claim a new trial for its card and device. A card or device that already had a trial on another
 * account ends this trial now, so Stripe charges the first period immediately.
 */
export async function enforceOneTrial(
  stripe: StripeApi,
  store: Store,
  sub: StripeSubscription,
  row: SubscriptionRow,
): Promise<"claimed" | "ended_reused" | "not_trialing"> {
  if (sub.status !== "trialing") return "not_trialing";
  let pmId = idOf(sub.default_payment_method ?? null);
  if (!pmId) {
    const customer = await stripe.customers.retrieve(idOf(sub.customer)!);
    pmId = customer.deleted ? null : idOf(customer.invoice_settings?.default_payment_method ?? null);
  }
  const fingerprint = pmId ? (await stripe.paymentMethods.retrieve(pmId)).card?.fingerprint ?? null : null;
  const cardHash = fingerprint ? await sha256(`card:${fingerprint}`) : null;
  const deviceHash = /^[a-f0-9]{64}$/.test(sub.metadata?.device_hash ?? "") ? sub.metadata!.device_hash! : null;
  // Without a card fingerprint the one-trial rule cannot be checked (Link, SEPA, PayPal...): fail closed.
  if (cardHash && (await store.claimTrial(row.user_id, cardHash, deviceHash))) return "claimed";
  await stripe.subscriptions.update(sub.id, { trial_end: "now", proration_behavior: "none" }, {
    idempotencyKey: `end-trial-${sub.id}`,
  });
  return "ended_reused";
}

const LIVE = new Set(["active", "trialing", "past_due"]);

/**
 * One live subscription per person. When the user already has an older live subscription, this one is a duplicate
 * (for example an old Checkout tab completed after a newer purchase): cancel it now and refund what it charged.
 * Both deliveries agree on which one is older (Stripe's created time, then id), so the older one is always kept.
 * The refund is recorded on the duplicate's row, so its own "deleted" event does not refund it a second time.
 */
export async function enforceSingleSubscription(
  stripe: StripeApi,
  store: Store,
  sub: StripeSubscription,
  row: SubscriptionRow,
  now: number,
): Promise<"single" | "duplicate_cancelled"> {
  const others = (await store.liveSubscriptions(row.user_id)).filter((id) => id !== sub.id);
  let older = false;
  for (const id of others) {
    const other = await stripe.subscriptions.retrieve(id);
    if (LIVE.has(other.status) && (other.created < sub.created || (other.created === sub.created && other.id < sub.id))) older = true;
  }
  if (!older) return "single";
  if (sub.status !== "canceled") {
    await stripe.subscriptions.cancel(sub.id, { prorate: false, invoice_now: false }, { idempotencyKey: `cancel-duplicate-${sub.id}` });
  }
  let refunded = false;
  for (const invoice of await chargedInvoices(stripe, sub)) {
    if ((await refundInvoice(stripe, invoice.id, row.user_id)) !== null) refunded = true;
  }
  if (refunded) await store.upsertSubscription({ ...row, refunded_at: row.refunded_at ?? new Date(now).toISOString() });
  return "duplicate_cancelled";
}

function subscriptionOfInvoice(invoice: StripeInvoice): string | null {
  return idOf(invoice.parent?.subscription_details?.subscription ?? null);
}

export async function handleEvent(stripe: StripeApi, store: Store, event: StripeEvent, now = Date.now()): Promise<void> {
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed": {
      const subscription = idOf(obj.subscription as string | { id: string } | null);
      if (obj.mode === "subscription" && subscription) {
        const synced = await syncSubscription(stripe, store, subscription);
        if (synced.stored && (await enforceSingleSubscription(stripe, store, synced.sub, synced.row, now)) === "duplicate_cancelled") {
          await syncSubscription(stripe, store, subscription);
        }
      }
      break;
    }
    case "invoice.paid": {
      const invoice = obj as unknown as StripeInvoice;
      const subId = subscriptionOfInvoice(invoice);
      if (subId) {
        const synced = await syncSubscription(stripe, store, subId, {
          invoiceId: invoice.id,
          paidAt: invoice.status_transitions?.paid_at ?? event.created,
          amountPaid: invoice.amount_paid ?? 0,
        });
        if (!synced.stored) {
          await applyRefundWindow(stripe, store, synced.sub, synced.row, now, false);
        } else if ((await enforceSingleSubscription(stripe, store, synced.sub, synced.row, now)) === "duplicate_cancelled") {
          await syncSubscription(stripe, store, subId);
        }
      }
      break;
    }
    case "invoice.payment_failed": {
      const subId = subscriptionOfInvoice(obj as unknown as StripeInvoice);
      if (subId) await syncSubscription(stripe, store, subId);
      break;
    }
    case "customer.subscription.trial_will_end": {
      // Sent 3 days before a trial ends: refresh trial_end so the app's 48-hour reminder is exact.
      await syncSubscription(stripe, store, obj.id as string);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed": {
      const { sub, row, stored } = await syncSubscription(stripe, store, obj.id as string);
      if (!stored) {
        // The account was deleted (its deletion cancelled this subscription): apply the guarantee from Stripe's data.
        await applyRefundWindow(stripe, store, sub, row, now, false);
        break;
      }
      if (event.type === "customer.subscription.created") {
        if ((await enforceSingleSubscription(stripe, store, sub, row, now)) === "duplicate_cancelled") {
          await syncSubscription(stripe, store, sub.id);
          break;
        }
        if ((await enforceOneTrial(stripe, store, sub, row)) === "ended_reused") {
          await syncSubscription(stripe, store, sub.id);
        }
      }
      if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
        await applyRefundWindow(stripe, store, sub, row, now);
      }
      break;
    }
    default:
      break;
  }
}

/** Full request flow minus signature verification (done by the caller with the Stripe SDK). */
export async function processEvent(stripe: StripeApi, store: Store, event: StripeEvent, now = Date.now()) {
  const state = await store.recordEvent(event.id, event.type);
  if (state === "processed") return { status: 200, body: { received: true, duplicate: true } };
  try {
    await handleEvent(stripe, store, event, now);
    await store.markEvent(event.id, null);
    return { status: 200, body: { received: true } };
  } catch (err) {
    await store.markEvent(event.id, String(err).slice(0, 1000));
    return { status: 500, body: { error: "handler failed" } }; // Stripe retries with backoff
  }
}

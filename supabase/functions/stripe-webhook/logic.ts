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
  items: { data: { price: { lookup_key: string | null }; current_period_start: number; current_period_end: number }[] };
}

export interface StripeInvoice {
  id: string;
  billing_reason: string | null;
  status: string | null;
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
    cancel(id: string, params: Record<string, unknown>, opts: { idempotencyKey: string }): Promise<unknown>;
  };
  invoices: { retrieve(id: string): Promise<StripeInvoice> };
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
  stripe_updated_at: string;
}

export interface Store {
  /** Insert the event id; "new" if inserted, "processed" if it was already handled, "retry" otherwise. */
  recordEvent(id: string, type: string): Promise<"new" | "processed" | "retry">;
  markEvent(id: string, error: string | null): Promise<void>;
  userForCustomer(customerId: string): Promise<string | null>;
  getSubscription(subscriptionId: string): Promise<SubscriptionRow | null>;
  upsertSubscription(row: SubscriptionRow): Promise<void>;
}

const idOf = (ref: string | { id: string } | null | undefined): string | null =>
  ref == null ? null : typeof ref === "string" ? ref : ref.id;
const iso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);

export async function syncSubscription(
  stripe: StripeApi,
  store: Store,
  subscriptionId: string,
  paid?: { invoiceId: string; paidAt: number; initial: boolean },
): Promise<{ sub: StripeSubscription; row: SubscriptionRow }> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId = idOf(sub.customer)!;
  const userId = sub.metadata?.user_id || (await store.userForCustomer(customerId));
  if (!userId) throw new Error(`no user for Stripe customer ${customerId}`);
  const existing = await store.getSubscription(sub.id);
  const item = sub.items.data[0];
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
    initial_invoice_id: paid?.initial ? paid.invoiceId : existing?.initial_invoice_id ?? null,
    initial_paid_at: paid?.initial ? iso(paid.paidAt) : existing?.initial_paid_at ?? null,
    refunded_at: existing?.refunded_at ?? null,
    stripe_updated_at: new Date(Math.max(sub.created, item?.current_period_start ?? 0, sub.canceled_at ?? 0) * 1000).toISOString(),
  };
  await store.upsertSubscription(row);
  return { sub, row };
}

/** The initial payment's invoice and time, from our row or (if invoice.paid was missed) from Stripe. */
async function initialPayment(stripe: StripeApi, row: SubscriptionRow, sub: StripeSubscription) {
  if (row.initial_invoice_id && row.initial_paid_at) {
    return { invoiceId: row.initial_invoice_id, paidAt: Date.parse(row.initial_paid_at) };
  }
  const latest = idOf(sub.latest_invoice);
  if (!latest) return null;
  const invoice = await stripe.invoices.retrieve(latest);
  const paidAt = invoice.status_transitions?.paid_at;
  if (invoice.billing_reason !== "subscription_create" || invoice.status !== "paid" || !paidAt) return null;
  return { invoiceId: invoice.id, paidAt: paidAt * 1000 };
}

export type RefundOutcome = "refunded" | "outside_window" | "not_cancelled" | "already_refunded" | "no_payment";

/** Apply the 48-hour guarantee after a subscription change. */
export async function applyRefundWindow(
  stripe: StripeApi,
  store: Store,
  sub: StripeSubscription,
  row: SubscriptionRow,
  now: number,
): Promise<RefundOutcome> {
  const cancelled = sub.cancel_at_period_end || sub.status === "canceled";
  if (!cancelled) return "not_cancelled";
  if (row.refunded_at) return "already_refunded";
  const initial = await initialPayment(stripe, row, sub);
  if (!initial) return "no_payment";
  if (now - initial.paidAt > REFUND_WINDOW_MS) return "outside_window";

  const payments = await stripe.invoicePayments.list({ invoice: initial.invoiceId, limit: 10 });
  const paid = payments.data.find((p) => p.status === "paid" && p.payment.type === "payment_intent");
  const paymentIntent = idOf(paid?.payment.payment_intent);
  if (!paymentIntent) return "no_payment";

  await stripe.refunds.create(
    { payment_intent: paymentIntent, reason: "requested_by_customer", metadata: { policy: "48h", user_id: row.user_id } },
    { idempotencyKey: `refund-${initial.invoiceId}` },
  );
  if (sub.status !== "canceled") {
    await stripe.subscriptions.cancel(sub.id, { prorate: false, invoice_now: false }, { idempotencyKey: `cancel-now-${sub.id}` });
  }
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

function subscriptionOfInvoice(invoice: StripeInvoice): string | null {
  return idOf(invoice.parent?.subscription_details?.subscription ?? null);
}

export async function handleEvent(stripe: StripeApi, store: Store, event: StripeEvent, now = Date.now()): Promise<void> {
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed": {
      const subscription = idOf(obj.subscription as string | { id: string } | null);
      if (obj.mode === "subscription" && subscription) await syncSubscription(stripe, store, subscription);
      break;
    }
    case "invoice.paid": {
      const invoice = obj as unknown as StripeInvoice;
      const subId = subscriptionOfInvoice(invoice);
      if (subId) {
        await syncSubscription(stripe, store, subId, {
          invoiceId: invoice.id,
          paidAt: invoice.status_transitions?.paid_at ?? event.created,
          initial: invoice.billing_reason === "subscription_create",
        });
      }
      break;
    }
    case "invoice.payment_failed": {
      const subId = subscriptionOfInvoice(obj as unknown as StripeInvoice);
      if (subId) await syncSubscription(stripe, store, subId);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed": {
      const { sub, row } = await syncSubscription(stripe, store, obj.id as string);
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

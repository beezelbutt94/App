import Stripe from "stripe";
import { env } from "../env.js";
import { db, must } from "../supabase.js";

let client: Stripe | undefined;

export function stripe(): Stripe {
  client ??= new Stripe(env().STRIPE_SECRET_KEY, { maxNetworkRetries: 2, appInfo: { name: "koshiyam-backend" } });
  return client;
}

export const PLANS = {
  weekly: { lookupKey: "koshiyam_weekly", amountCents: 800, interval: "week" },
  monthly: { lookupKey: "koshiyam_monthly", amountCents: 2000, interval: "month" },
  yearly: { lookupKey: "koshiyam_yearly", amountCents: 20000, interval: "year" },
} as const;
export type PlanCode = keyof typeof PLANS;

export const REFUND_WINDOW_MS = 48 * 3600 * 1000;

export function planForLookupKey(key: string | null | undefined): PlanCode | null {
  const entry = Object.entries(PLANS).find(([, p]) => p.lookupKey === key);
  return entry ? (entry[0] as PlanCode) : null;
}

export async function priceIdFor(plan: PlanCode): Promise<string> {
  const prices = await stripe().prices.list({ lookup_keys: [PLANS[plan].lookupKey], active: true, limit: 1 });
  const price = prices.data[0];
  if (!price) throw new Error(`Stripe price ${PLANS[plan].lookupKey} not found — run npm run stripe:setup`);
  return price.id;
}

/** Find or create the Stripe customer for a user. The idempotency key makes concurrent calls safe. */
export async function ensureCustomer(userId: string, email: string | null): Promise<string> {
  const profile = must(await db().from("profiles").select("stripe_customer_id").eq("id", userId).single(), "profile") as {
    stripe_customer_id: string | null;
  };
  if (profile.stripe_customer_id) return profile.stripe_customer_id;
  const customer = await stripe().customers.create(
    { email: email ?? undefined, metadata: { user_id: userId } },
    { idempotencyKey: `customer-${userId}` },
  );
  must(await db().from("profiles").update({ stripe_customer_id: customer.id }).eq("id", userId), "save customer");
  return customer.id;
}

const iso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);

/**
 * Mirror a subscription into Postgres from Stripe's CURRENT state (re-fetched, never from the
 * event payload), so duplicate, delayed or out-of-order webhook deliveries all converge on
 * the same row. `stripe_updated_at` guards against an older snapshot overwriting a newer one.
 */
export async function syncSubscription(subscriptionId: string, paidAt?: number | null): Promise<void> {
  const sub = await stripe().subscriptions.retrieve(subscriptionId, { expand: ["items.data.price"] });
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let userId = sub.metadata?.user_id ?? null;
  if (!userId) {
    const owner = must(await db().from("profiles").select("id").eq("stripe_customer_id", customerId).maybeSingle(), "owner") as
      { id: string } | null;
    userId = owner?.id ?? null;
  }
  if (!userId) throw new Error(`no user for Stripe customer ${customerId}`);

  const item = sub.items.data[0];
  const plan = planForLookupKey(item?.price.lookup_key) ?? "monthly";
  const latestInvoiceId = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice?.id ?? null;
  const stripeUpdatedAt = new Date(Math.max(sub.created, item?.current_period_start ?? 0, sub.canceled_at ?? 0) * 1000);

  const existing = must(
    await db().from("subscriptions").select("stripe_updated_at, latest_invoice_id, latest_paid_at")
      .eq("stripe_subscription_id", sub.id).maybeSingle(),
    "existing subscription",
  ) as { stripe_updated_at: string; latest_invoice_id: string | null; latest_paid_at: string | null } | null;

  const row = {
    user_id: userId,
    stripe_subscription_id: sub.id,
    stripe_customer_id: customerId,
    plan,
    status: sub.status,
    current_period_start: iso(item?.current_period_start),
    current_period_end: iso(item?.current_period_end),
    cancel_at_period_end: sub.cancel_at_period_end,
    latest_invoice_id: latestInvoiceId,
    latest_paid_at: paidAt ? iso(paidAt) : existing?.latest_paid_at ?? null,
    stripe_updated_at: stripeUpdatedAt.toISOString(),
  };
  if (existing && new Date(existing.stripe_updated_at) > stripeUpdatedAt && !paidAt) return; // stale snapshot
  must(await db().from("subscriptions").upsert(row, { onConflict: "stripe_subscription_id" }), "upsert subscription");
}

/** The payment intent that paid an invoice (Stripe API 2025+: via invoice payments). */
export async function paymentIntentForInvoice(invoiceId: string): Promise<string | null> {
  const payments = await stripe().invoicePayments.list({ invoice: invoiceId, limit: 10 });
  for (const p of payments.data) {
    if (p.status === "paid" && p.payment.type === "payment_intent" && p.payment.payment_intent) {
      return typeof p.payment.payment_intent === "string" ? p.payment.payment_intent : p.payment.payment_intent.id;
    }
  }
  return null;
}

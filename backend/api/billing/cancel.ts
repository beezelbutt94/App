/**
 * POST /api/billing/cancel
 *
 * Within 48 hours of the latest payment: the payment is refunded in full and the subscription
 * ends immediately. Afterwards: the subscription stays active until the end of the paid period
 * and is not renewed. Refunds use an idempotency key per invoice, so retries never refund twice.
 */
import { REFUND_WINDOW_MS, paymentIntentForInvoice, stripe, syncSubscription } from "../../src/billing/stripe.js";
import { HttpError, handle, json } from "../../src/http.js";
import { db, must, requireUser } from "../../src/supabase.js";

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const sub = must(
    await db().from("subscriptions")
      .select("stripe_subscription_id, latest_invoice_id, latest_paid_at, refunded_at, status, current_period_end")
      .eq("user_id", user.id).in("status", ["active", "trialing", "past_due"])
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    "subscription",
  ) as {
    stripe_subscription_id: string; latest_invoice_id: string | null; latest_paid_at: string | null;
    refunded_at: string | null; status: string; current_period_end: string | null;
  } | null;
  if (!sub) throw new HttpError(404, "no_subscription", "No active subscription");

  const paidAt = sub.latest_paid_at ? new Date(sub.latest_paid_at).getTime() : null;
  const withinWindow = paidAt !== null && Date.now() - paidAt <= REFUND_WINDOW_MS && !sub.refunded_at;

  if (withinWindow && sub.latest_invoice_id) {
    const paymentIntent = await paymentIntentForInvoice(sub.latest_invoice_id);
    if (!paymentIntent) throw new HttpError(409, "refund_unavailable", "The payment could not be located; contact support");
    const refund = await stripe().refunds.create(
      { payment_intent: paymentIntent, reason: "requested_by_customer", metadata: { user_id: user.id, policy: "48h" } },
      { idempotencyKey: `refund-${sub.latest_invoice_id}` },
    );
    await stripe().subscriptions.cancel(sub.stripe_subscription_id, { prorate: false, invoice_now: false },
      { idempotencyKey: `cancel-now-${sub.stripe_subscription_id}` });
    must(await db().from("subscriptions").update({ refunded_at: new Date().toISOString() })
      .eq("stripe_subscription_id", sub.stripe_subscription_id), "mark refunded");
    await syncSubscription(sub.stripe_subscription_id);
    return json({ outcome: "refunded_and_cancelled", refund_id: refund.id, refund_status: refund.status,
      amount_eur: refund.amount / 100 });
  }

  await stripe().subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: true });
  await syncSubscription(sub.stripe_subscription_id);
  return json({ outcome: "cancel_at_period_end", access_until: sub.current_period_end });
});

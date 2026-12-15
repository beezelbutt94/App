/**
 * POST /api/billing/cancel
 *
 * Asks Stripe to end the subscription at the end of the paid period. The Stripe webhook (Supabase
 * Edge Function `stripe-webhook`) sees the cancellation and, if it falls within 48 hours of the
 * initial payment, refunds that payment in full and ends premium access immediately. Cancelling in
 * the Stripe customer portal goes through exactly the same path. Cancelling during the free trial
 * charges nothing: the subscription simply ends when the trial does.
 */
import { REFUND_WINDOW_MS, stripe, type PlanCode } from "../../src/billing/stripe.js";
import { HttpError, handle, json } from "../../src/http.js";
import { db, must, requireUser } from "../../src/supabase.js";

/**
 * What the webhook will refund: the initial payment and every later payment on the subscription (a plan change in the
 * portal), since premium access ends at once. Read from Stripe, so it is the amount actually paid (after any promotion
 * code), not the list price.
 */
async function refundableCents(subscriptionId: string, initialInvoiceId: string | null, initialPaidAt: number): Promise<number> {
  const listed = await stripe().invoices.list({ subscription: subscriptionId, status: "paid", limit: 100 });
  const invoices = listed.data.filter((i) => i.amount_paid > 0 &&
    ((i.status_transitions?.paid_at ?? 0) * 1000 >= initialPaidAt - 1000 || i.id === initialInvoiceId));
  if (initialInvoiceId && !invoices.some((i) => i.id === initialInvoiceId)) {
    const initial = await stripe().invoices.retrieve(initialInvoiceId);
    if (initial.status === "paid" && initial.amount_paid > 0) invoices.push(initial);
  }
  return invoices.reduce((sum, i) => sum + i.amount_paid, 0);
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const sub = must(
    await db().from("subscriptions")
      .select("stripe_subscription_id, plan, status, initial_invoice_id, initial_paid_at, refunded_at, current_period_end, trial_end")
      .eq("user_id", user.id).in("status", ["active", "trialing", "past_due"])
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    "subscription",
  ) as { stripe_subscription_id: string; plan: PlanCode; status: string; initial_invoice_id: string | null;
    initial_paid_at: string | null; refunded_at: string | null; current_period_end: string | null; trial_end: string | null } | null;
  if (!sub) throw new HttpError(404, "no_subscription", "No active subscription");

  const paidAt = sub.initial_paid_at ? Date.parse(sub.initial_paid_at) : null;
  const refundDue = paidAt !== null && !sub.refunded_at && Date.now() - paidAt <= REFUND_WINDOW_MS;
  // Read before cancelling: if Stripe cannot answer, nothing has changed and the customer can simply try again.
  const refundCents = refundDue ? await refundableCents(sub.stripe_subscription_id, sub.initial_invoice_id, paidAt!) : 0;

  // Setting cancel_at_period_end is naturally idempotent; no idempotency key, so cancelling again
  // after resuming in the portal is not swallowed by a cached response.
  await stripe().subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: true });

  if (sub.status === "trialing" && !sub.initial_paid_at) {
    return json({ outcome: "trial_cancelled", access_until: sub.trial_end ?? sub.current_period_end });
  }
  return json(
    refundDue
      ? { outcome: "refund_pending", amount_eur: refundCents / 100 }
      : { outcome: "cancel_at_period_end", access_until: sub.current_period_end },
  );
});

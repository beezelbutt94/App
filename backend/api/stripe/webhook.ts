/**
 * POST /api/stripe/webhook — Stripe event receiver.
 *
 * 1. The signature is verified against the RAW body (anything else is rejected with 400).
 * 2. The event id is recorded in `stripe_events`; a replay of an already-processed event is
 *    acknowledged without doing anything again.
 * 3. Handlers re-read the subscription from Stripe and upsert it, so even concurrent duplicate
 *    deliveries converge on the same state. No handler moves money.
 */
import type Stripe from "stripe";
import { stripe, syncSubscription } from "../../src/billing/stripe.js";
import { env } from "../../src/env.js";
import { json } from "../../src/http.js";
import { db } from "../../src/supabase.js";

const subscriptionIdOfInvoice = (invoice: Stripe.Invoice): string | null => {
  const ref = invoice.parent?.subscription_details?.subscription;
  return typeof ref === "string" ? ref : ref?.id ?? null;
};

export async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode === "subscription" && session.subscription) {
        await syncSubscription(typeof session.subscription === "string" ? session.subscription : session.subscription.id);
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      await syncSubscription(event.data.object.id);
      break;
    case "invoice.paid": {
      const invoice = event.data.object;
      const subId = subscriptionIdOfInvoice(invoice);
      if (subId) await syncSubscription(subId, invoice.status_transitions?.paid_at ?? event.created);
      break;
    }
    case "invoice.payment_failed": {
      const subId = subscriptionIdOfInvoice(event.data.object);
      if (subId) await syncSubscription(subId);
      break;
    }
    default:
      break; // not subscribed in the dashboard; acknowledged so Stripe stops retrying
  }
}

export async function POST(request: Request): Promise<Response> {
  const signature = request.headers.get("stripe-signature");
  const raw = await request.text();
  if (!signature) return json({ error: "missing signature" }, 400);

  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, signature, env().STRIPE_WEBHOOK_SECRET);
  } catch {
    return json({ error: "invalid signature" }, 400);
  }

  const { data: inserted, error: insertError } = await db()
    .from("stripe_events")
    .upsert({ id: event.id, type: event.type }, { onConflict: "id", ignoreDuplicates: true })
    .select("id");
  if (insertError) return json({ error: "storage unavailable" }, 500); // Stripe retries
  if (!inserted?.length) {
    const { data: prior } = await db().from("stripe_events").select("processed_at").eq("id", event.id).single();
    if (prior?.processed_at) return json({ received: true, duplicate: true });
  }

  try {
    await handleEvent(event);
    await db().from("stripe_events").update({ processed_at: new Date().toISOString(), error: null }).eq("id", event.id);
    return json({ received: true });
  } catch (err) {
    console.error("webhook handler failed", event.type, err);
    await db().from("stripe_events").update({ error: String(err).slice(0, 1000) }).eq("id", event.id);
    return json({ error: "handler failed" }, 500); // Stripe retries with backoff
  }
}

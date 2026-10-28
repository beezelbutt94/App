import type Stripe from "stripe";
import { PLANS } from "./plans.js";

/** Events the stripe-webhook Edge Function handles. */
export const WEBHOOK_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.trial_will_end",
  "invoice.paid",
  "invoice.payment_failed",
];

export function webhookUrlFor(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/$/, "")}/functions/v1/stripe-webhook`;
}

/** The product and one price per plan (found by lookup key, created when missing). Idempotent. */
export async function ensureCatalog(stripe: Stripe): Promise<void> {
  const missing: [string, (typeof PLANS)[keyof typeof PLANS]][] = [];
  for (const [code, plan] of Object.entries(PLANS)) {
    const found = await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 });
    if (!found.data[0]) missing.push([code, plan]);
  }
  if (!missing.length) return;
  const existing = await stripe.products.search({ query: "metadata['app']:'koshiyam'" });
  const product = existing.data[0] ?? (await stripe.products.create(
    {
      name: "КоШиЯм Premium",
      description: "Неограничени AI менюта и списъци за пазаруване по актуалните промоции",
      metadata: { app: "koshiyam" },
    },
    { idempotencyKey: "koshiyam-product-v1" },
  ));
  for (const [code, plan] of missing) {
    await stripe.prices.create(
      {
        product: product.id,
        currency: "eur",
        unit_amount: plan.amountCents,
        recurring: { interval: plan.interval },
        lookup_key: plan.lookupKey,
        transfer_lookup_key: true,
        tax_behavior: "inclusive",
        nickname: `КоШиЯм ${code}`,
      },
      { idempotencyKey: `koshiyam-price-${plan.lookupKey}-${plan.amountCents}` },
    );
  }
}

/**
 * The webhook endpoint for `url`, with its events kept up to date. `secret` is set only when the endpoint was
 * created now: Stripe shows a signing secret once, so the caller must store it.
 */
export async function ensureWebhook(stripe: Stripe, url: string): Promise<{ id: string; secret?: string }> {
  const hooks = await stripe.webhookEndpoints.list({ limit: 100 });
  const hook = hooks.data.find((h) => h.url === url);
  if (hook) {
    const current = new Set(hook.enabled_events);
    if (hook.status !== "enabled" || WEBHOOK_EVENTS.some((e) => !current.has(e))) {
      await stripe.webhookEndpoints.update(hook.id, { enabled_events: WEBHOOK_EVENTS, disabled: false });
    }
    return { id: hook.id };
  }
  const created = await stripe.webhookEndpoints.create({
    url,
    enabled_events: WEBHOOK_EVENTS,
    description: "КоШиЯм subscriptions (Supabase Edge Function stripe-webhook)",
  });
  return { id: created.id, secret: created.secret };
}

/** A default customer-portal configuration (a new Stripe account has none, and the portal refuses to open). */
export async function ensurePortal(stripe: Stripe): Promise<void> {
  const defaults = await stripe.billingPortal.configurations.list({ is_default: true, active: true, limit: 1 });
  if (defaults.data[0]) return;
  const prices: string[] = [];
  let product: string | undefined;
  for (const plan of Object.values(PLANS)) {
    const found = await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 });
    const price = found.data[0];
    if (price) {
      prices.push(price.id);
      product = typeof price.product === "string" ? price.product : price.product.id;
    }
  }
  await stripe.billingPortal.configurations.create(
    {
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["email"] },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
        ...(product && prices.length > 1
          ? { subscription_update: { enabled: true, default_allowed_updates: ["price"], products: [{ product, prices }] } }
          : {}),
      },
    },
    { idempotencyKey: `koshiyam-portal-${prices.join("-")}` },
  );
}

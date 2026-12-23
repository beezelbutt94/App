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

type Plan = (typeof PLANS)[keyof typeof PLANS];

/** Whether a Stripe price charges exactly what the plan advertises. */
const matchesPlan = (price: Stripe.Price, plan: Plan) =>
  price.unit_amount === plan.amountCents && price.currency === "eur" && price.recurring?.interval === plan.interval &&
  (price.recurring?.interval_count ?? 1) === 1;

/**
 * The product and one price per plan, found by lookup key. A missing price is created; a price whose amount or interval
 * no longer matches PLANS is replaced (the new price takes over the lookup key, the old one is deactivated), so
 * checkout always charges what the app and the website show. Idempotent.
 */
export async function ensureCatalog(stripe: Stripe): Promise<void> {
  const changes: [string, Plan, Stripe.Price | undefined][] = [];
  for (const [code, plan] of Object.entries(PLANS)) {
    const found = await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 });
    const current = found.data[0];
    if (!current || !matchesPlan(current, plan)) changes.push([code, plan, current]);
  }
  if (!changes.length) return;
  const existing = await stripe.products.search({ query: "metadata['app']:'koshiyam'" });
  const product = existing.data[0] ?? (await stripe.products.create(
    {
      name: "КоШиЯм Premium",
      description: "Неограничени AI менюта и списъци за пазаруване по актуалните промоции",
      metadata: { app: "koshiyam" },
    },
    { idempotencyKey: "koshiyam-product-v1" },
  ));
  for (const [code, plan, outdated] of changes) {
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
      // The price being replaced is part of the key: a price changed and changed back within a day would otherwise
      // get the stored answer of the first creation (a price retired since) and no new price at all.
      { idempotencyKey: `koshiyam-price-${plan.lookupKey}-${plan.amountCents}-${plan.interval}-replaces-${outdated?.id ?? "none"}` },
    );
    // Stripe's answer can be a stored copy, so the old price is retired only after a live read shows its successor.
    const live = (await stripe.prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 })).data[0];
    if (!live || live.id === outdated?.id || !matchesPlan(live, plan)) {
      throw new Error(`Stripe has no active ${code} price of ${plan.amountCents} cents per ${plan.interval} under ` +
        `${plan.lookupKey}; nothing was retired. Run the setup again.`);
    }
    // Existing subscribers keep the price they signed up for; new checkouts can no longer select the old one.
    if (outdated) await stripe.prices.update(outdated.id, { active: false });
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

/** The current price of every plan, with their product (after ensureCatalog). */
async function currentPrices(stripe: Stripe): Promise<{ product?: string; prices: string[] }> {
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
  return { product, prices };
}

/**
 * A default customer-portal configuration (a new Stripe account has none, and the portal refuses to open). When one
 * exists, its plan switcher is kept pointing at the current prices, so the portal never sells a retired price.
 */
export async function ensurePortal(stripe: Stripe): Promise<void> {
  const { product, prices } = await currentPrices(stripe);
  const update = product && prices.length > 1
    ? { enabled: true, default_allowed_updates: ["price" as const], products: [{ product, prices }] }
    : undefined;
  const defaults = await stripe.billingPortal.configurations.list({ is_default: true, active: true, limit: 1 });
  const current = defaults.data[0];
  if (current) {
    const offered = current.features.subscription_update.enabled
      ? current.features.subscription_update.products?.flatMap((p) => p.prices) ?? []
      : null;
    if (update && offered && [...offered].sort().join() !== [...prices].sort().join()) {
      await stripe.billingPortal.configurations.update(current.id, { features: { subscription_update: update } });
    }
    return;
  }
  await stripe.billingPortal.configurations.create(
    {
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["email"] },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
        ...(update ? { subscription_update: update } : {}),
      },
    },
    { idempotencyKey: `koshiyam-portal-${prices.join("-")}` },
  );
}

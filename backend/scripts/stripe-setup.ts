/**
 * Idempotently creates the КоШиЯм products, prices and webhook endpoint in YOUR Stripe account.
 *   STRIPE_SECRET_KEY=sk_test_... npm run stripe:setup
 * The webhook targets the Supabase Edge Function `stripe-webhook` (override with WEBHOOK_URL).
 * Run once in test mode, then again with the live key.
 */
import Stripe from "stripe";
import { PLANS } from "../src/billing/stripe.js";

const key = process.env.STRIPE_SECRET_KEY ?? "";
const webhookUrl = process.env.WEBHOOK_URL ??
  `${(process.env.SUPABASE_URL ?? "https://vrmcostsvticqtyqycky.supabase.co").replace(/\/$/, "")}/functions/v1/stripe-webhook`;
if (!key) throw new Error("Set STRIPE_SECRET_KEY");
const stripe = new Stripe(key);

const EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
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

async function main() {
  const existing = await stripe.products.search({ query: "metadata['app']:'koshiyam'" });
  const product = existing.data[0] ?? (await stripe.products.create({
    name: "КоШиЯм Premium",
    description: "Неограничени AI менюта и списъци за пазаруване по актуалните промоции",
    metadata: { app: "koshiyam" },
  }));
  console.log("product", product.id);

  for (const [code, plan] of Object.entries(PLANS)) {
    const found = await stripe.prices.list({ lookup_keys: [plan.lookupKey], limit: 1 });
    if (found.data[0]) {
      console.log("price exists", code, found.data[0].id);
      continue;
    }
    const price = await stripe.prices.create({
      product: product.id,
      currency: "eur",
      unit_amount: plan.amountCents,
      recurring: { interval: plan.interval },
      lookup_key: plan.lookupKey,
      tax_behavior: "inclusive",
      nickname: `КоШиЯм ${code}`,
    });
    console.log("price created", code, price.id);
  }

  const url = webhookUrl;
  const hooks = await stripe.webhookEndpoints.list({ limit: 100 });
  const hook = hooks.data.find((h) => h.url === url);
  if (hook) {
    await stripe.webhookEndpoints.update(hook.id, { enabled_events: EVENTS });
    console.log("webhook updated", hook.id, "(signing secret unchanged)");
  } else {
    const created = await stripe.webhookEndpoints.create({ url, enabled_events: EVENTS });
    console.log("webhook created", created.id);
    console.log("STRIPE_WEBHOOK_SECRET =", created.secret, " <- store as a Supabase Edge Function secret");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

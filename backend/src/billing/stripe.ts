import Stripe from "stripe";
import { env } from "../env.js";
import { HttpError } from "../http.js";
import { db, must } from "../supabase.js";
import { PLANS, type PlanCode } from "./plans.js";
import { ensureCatalog, ensurePortal, ensureWebhook, webhookUrlFor } from "./setup.js";

let client: Stripe | undefined;

/** A secret (sk_) or restricted (rk_) API key; publishable keys and webhook secrets cannot call the API. */
export function usableStripeKey(key: string | undefined): key is string {
  return !!key && /^(sk|rk)_(test|live)_/.test(key);
}

export function stripe(): Stripe {
  if (!client) {
    const key = env().STRIPE_SECRET_KEY;
    if (!usableStripeKey(key)) {
      console.error(key ? "STRIPE_SECRET_KEY is not a secret or restricted API key (sk_/rk_)" : "STRIPE_SECRET_KEY is not set");
      throw new HttpError(503, "billing_not_configured", "Payments are not available yet.");
    }
    client = new Stripe(key, { maxNetworkRetries: 2, appInfo: { name: "koshiyam-backend" } });
  }
  return client;
}

export { PLANS, type PlanCode } from "./plans.js";

// Webhook handling and the 48-hour refund live in the Supabase Edge Function
// (supabase/functions/stripe-webhook); this module only starts checkouts and cancellations.
export const REFUND_WINDOW_MS = 48 * 3600 * 1000;
/** New subscribers who have never had a trial get this many days before the first charge. */
export const TRIAL_DAYS = 7;

export function planForLookupKey(key: string | null | undefined): PlanCode | null {
  const entry = Object.entries(PLANS).find(([, p]) => p.lookupKey === key);
  return entry ? (entry[0] as PlanCode) : null;
}

let ready: Promise<void> | undefined;

/**
 * Makes payments work from STRIPE_SECRET_KEY alone, once per server instance: creates the prices if missing,
 * creates the webhook endpoint for the stripe-webhook Edge Function and stores the key and the endpoint's signing
 * secret in Supabase Vault, where the function reads them.
 */
export function ensureBilling(): Promise<void> {
  ready ??= (async () => {
    const s = stripe();
    await ensureCatalog(s);
    await ensurePortal(s);
    await storeSecret("stripe_secret_key", env().STRIPE_SECRET_KEY!);
    const hook = await ensureWebhook(s, webhookUrlFor(env().SUPABASE_URL));
    if (hook.secret) {
      try {
        await storeSecret("stripe_webhook_secret", hook.secret);
      } catch (err) {
        // Without its secret the new endpoint could never be verified: remove it so the next attempt recreates it.
        await s.webhookEndpoints.del(hook.id).catch(() => undefined);
        throw err;
      }
    } else if (!(await hasSecret("stripe_webhook_secret"))) {
      console.warn(`Stripe webhook ${hook.id} exists but its signing secret is not in Vault; ` +
        "the stripe-webhook function needs STRIPE_WEBHOOK_SECRET set by hand, or delete the endpoint in Stripe");
    }
  })().catch((err) => {
    ready = undefined;
    throw err;
  });
  return ready;
}

async function storeSecret(name: "stripe_secret_key" | "stripe_webhook_secret", value: string): Promise<void> {
  const { error } = await db().rpc("billing_secret_put", { p_name: name, p_value: value });
  if (error) throw new Error(`storing ${name}: ${error.message}`);
}

async function hasSecret(name: string): Promise<boolean> {
  const { data, error } = await db().rpc("billing_secret", { p_name: name });
  return !error && typeof data === "string" && data.length > 0;
}

export async function priceIdFor(plan: PlanCode): Promise<string> {
  const prices = await stripe().prices.list({ lookup_keys: [PLANS[plan].lookupKey], active: true, limit: 1 });
  const price = prices.data[0];
  if (!price) throw new Error(`Stripe price ${PLANS[plan].lookupKey} not found after setup`);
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

import Stripe from "stripe";
import { env } from "../env.js";
import { HttpError } from "../http.js";
import { db, must } from "../supabase.js";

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

export const PLANS = {
  weekly: { lookupKey: "koshiyam_weekly", amountCents: 800, interval: "week" },
  monthly: { lookupKey: "koshiyam_monthly", amountCents: 2000, interval: "month" },
  yearly: { lookupKey: "koshiyam_yearly", amountCents: 20000, interval: "year" },
} as const;
export type PlanCode = keyof typeof PLANS;

// Webhook handling and the 48-hour refund live in the Supabase Edge Function
// (supabase/functions/stripe-webhook); this module only starts checkouts and cancellations.
export const REFUND_WINDOW_MS = 48 * 3600 * 1000;
/** New subscribers who have never had a trial get this many days before the first charge. */
export const TRIAL_DAYS = 7;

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

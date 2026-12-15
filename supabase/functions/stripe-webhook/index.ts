// Supabase Edge Function: Stripe webhook receiver (deploy with verify_jwt = false; Stripe signs
// requests itself). The Stripe key and the endpoint's signing secret come from Supabase Vault, where the API
// stores them on the first checkout (public.billing_secret); function secrets STRIPE_SECRET_KEY and
// STRIPE_WEBHOOK_SECRET are the fallback. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Stripe from "npm:stripe@23";
import { createClient } from "npm:@supabase/supabase-js@2";
import { processEvent, type Store, type StripeApi, type StripeEvent, type SubscriptionRow } from "./logic.ts";

const cryptoProvider = Stripe.createSubtleCryptoProvider();
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

async function vaultSecret(name: string): Promise<string | undefined> {
  const { data, error } = await db.rpc("billing_secret", { p_name: name });
  if (error) console.error("billing_secret", name, error.message);
  return typeof data === "string" && data ? data : undefined;
}

// Read per request until both are known (the API writes them on the first checkout), then kept for the worker.
let config: { key: string; webhookSecret: string; stripe: Stripe } | undefined;
async function billingConfig() {
  if (config) return config;
  const key = (await vaultSecret("stripe_secret_key")) ?? Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = (await vaultSecret("stripe_webhook_secret")) ?? Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!key || !webhookSecret) return undefined;
  config = { key, webhookSecret, stripe: new Stripe(key, { httpClient: Stripe.createFetchHttpClient() }) };
  return config;
}

const store: Store = {
  async recordEvent(id, type) {
    const { data, error } = await db.from("stripe_events")
      .upsert({ id, type }, { onConflict: "id", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(`stripe_events: ${error.message}`);
    if (data?.length) return "new";
    const { data: prior } = await db.from("stripe_events").select("processed_at").eq("id", id).single();
    return prior?.processed_at ? "processed" : "retry";
  },
  async markEvent(id, error) {
    await db.from("stripe_events")
      .update(error ? { error } : { processed_at: new Date().toISOString(), error: null }).eq("id", id);
  },
  async userForCustomer(customerId) {
    const { data } = await db.from("profiles").select("id").eq("stripe_customer_id", customerId).maybeSingle();
    return data?.id ?? null;
  },
  async userExists(userId) {
    const { data, error } = await db.from("profiles").select("id").eq("id", userId).maybeSingle();
    if (error) throw new Error(`profiles: ${error.message}`);
    return !!data;
  },
  async liveSubscriptions(userId) {
    const { data, error } = await db.from("subscriptions").select("stripe_subscription_id")
      .eq("user_id", userId).in("status", ["active", "trialing", "past_due"]);
    if (error) throw new Error(`subscriptions: ${error.message}`);
    return (data ?? []).map((r: { stripe_subscription_id: string }) => r.stripe_subscription_id);
  },
  async getSubscription(subscriptionId) {
    const { data } = await db.from("subscriptions").select("*").eq("stripe_subscription_id", subscriptionId).maybeSingle();
    return (data as SubscriptionRow | null) ?? null;
  },
  async upsertSubscription(row) {
    const { error } = await db.from("subscriptions").upsert(row, { onConflict: "stripe_subscription_id" });
    if (error) throw new Error(`subscriptions: ${error.message}`);
  },
  async claimTrial(userId, cardHash, deviceHash) {
    const { data, error } = await db.rpc("claim_trial", {
      p_user: userId, p_card_hash: cardHash, p_device_hash: deviceHash,
    });
    if (error) throw new Error(`claim_trial: ${error.message}`);
    return data === true;
  },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const billing = await billingConfig();
  if (!billing) return json({ error: "billing not configured" }, 503); // Stripe keeps retrying until it is
  const signature = req.headers.get("stripe-signature");
  if (!signature) return json({ error: "missing signature" }, 400);
  const raw = await req.text();
  let event: StripeEvent;
  try {
    event = (await billing.stripe.webhooks.constructEventAsync(
      raw, signature, billing.webhookSecret, undefined, cryptoProvider,
    )) as unknown as StripeEvent;
  } catch {
    // The key or secret may have been rotated since this worker cached them: read them again next time.
    config = undefined;
    return json({ error: "invalid signature" }, 400);
  }
  try {
    const result = await processEvent(billing.stripe as unknown as StripeApi, store, event);
    return json(result.body, result.status);
  } catch (err) {
    console.error("webhook failed", event.type, err);
    return json({ error: "storage unavailable" }, 500);
  }
});

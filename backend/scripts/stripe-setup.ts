/**
 * Creates the КоШиЯм product, prices, customer-portal configuration and webhook endpoint in YOUR Stripe account.
 * The API does the same on the first checkout and stores the secrets in Supabase Vault itself, so this script is
 * only needed to prepare an account by hand:
 *   STRIPE_SECRET_KEY=sk_test_... npm run stripe:setup
 * The webhook targets the Supabase Edge Function `stripe-webhook` (override with WEBHOOK_URL).
 */
import Stripe from "stripe";
import { ensureCatalog, ensurePortal, ensureWebhook, webhookUrlFor } from "../src/billing/setup.js";

const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!key) throw new Error("Set STRIPE_SECRET_KEY");
const stripe = new Stripe(key);
const url = process.env.WEBHOOK_URL ?? webhookUrlFor(process.env.SUPABASE_URL ?? "https://vrmcostsvticqtyqycky.supabase.co");

async function main() {
  await ensureCatalog(stripe);
  console.log("prices ready");
  await ensurePortal(stripe);
  console.log("customer portal ready");
  const hook = await ensureWebhook(stripe, url);
  if (hook.secret) {
    console.log("webhook created", hook.id);
    console.log("STRIPE_WEBHOOK_SECRET =", hook.secret, " <- store as a Supabase Edge Function secret");
  } else {
    console.log("webhook ready", hook.id, "(signing secret unchanged)");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

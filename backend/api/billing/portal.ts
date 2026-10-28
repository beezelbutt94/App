/** POST /api/billing/portal — Stripe customer portal (invoices, payment method, plan changes). */
import { ensureBilling, ensureCustomer, stripe } from "../../src/billing/stripe.js";
import { env } from "../../src/env.js";
import { handle, json } from "../../src/http.js";
import { requireUser } from "../../src/supabase.js";

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  await ensureBilling();
  const customer = await ensureCustomer(user.id, user.email);
  const session = await stripe().billingPortal.sessions.create({
    customer,
    return_url: `${env().PUBLIC_BASE_URL}/api/billing/return?status=portal`,
  });
  return json({ url: session.url });
});

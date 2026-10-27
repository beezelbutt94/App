/**
 * POST /api/account/delete — GDPR art. 17 erasure.
 * Cancels any live subscription immediately, deletes the Stripe customer's personal data and
 * removes the Supabase user (profile, preferences, menus and grocery lists cascade).
 */
import { stripe } from "../../src/billing/stripe.js";
import { handle, json } from "../../src/http.js";
import { db, must, requireUser } from "../../src/supabase.js";

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const subs = must(
    await db().from("subscriptions").select("stripe_subscription_id, status").eq("user_id", user.id),
    "subscriptions",
  ) as { stripe_subscription_id: string; status: string }[];
  for (const s of subs.filter((x) => ["active", "trialing", "past_due", "unpaid"].includes(x.status))) {
    await stripe().subscriptions.cancel(s.stripe_subscription_id, { prorate: false });
  }
  const profile = must(await db().from("profiles").select("stripe_customer_id").eq("id", user.id).single(), "profile") as {
    stripe_customer_id: string | null;
  };
  // Stripe keeps invoices for tax law (Accounting Act, 10 years); deleting the customer removes its personal details.
  if (profile.stripe_customer_id) await stripe().customers.del(profile.stripe_customer_id);
  const { error } = await db().auth.admin.deleteUser(user.id);
  if (error) throw new Error(`delete user: ${error.message}`);
  return json({ deleted: true });
});

/**
 * POST /api/billing/checkout  { "plan": "weekly" | "monthly" | "yearly" }
 * Returns a Stripe Checkout URL that the app opens in a Custom Tab.
 */
import { z } from "zod";
import { PLANS, ensureCustomer, priceIdFor, stripe } from "../../src/billing/stripe.js";
import { env } from "../../src/env.js";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { db, must, requireUser } from "../../src/supabase.js";

const Body = z.object({
  plan: z.enum(["weekly", "monthly", "yearly"]),
  locale: z.enum(["bg", "en"]).default("bg"),
  // The user ticked "start now" (EU Directive 2011/83 art. 16): required before the service begins.
  immediate_start_consent: z.literal(true),
});

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJson(request, Body);

  const active = must(
    await db().from("subscriptions").select("id").eq("user_id", user.id).in("status", ["active", "trialing", "past_due"]),
    "active subscriptions",
  ) as { id: string }[];
  if (active.length) {
    // Prevents double-charging: one live subscription per user. Plan changes go through the portal.
    throw new HttpError(409, "already_subscribed", "You already have an active subscription");
  }

  const customer = await ensureCustomer(user.id, user.email);
  const price = await priceIdFor(body.plan);
  const base = env().PUBLIC_BASE_URL;
  // Same user + plan within the same 10 minutes => the same Checkout Session (double taps are harmless).
  const bucket = Math.floor(Date.now() / 600_000);
  const refundNote = body.locale === "bg"
    ? "Можете да анулирате в рамките на 48 часа след плащането и да получите пълно възстановяване."
    : "You can cancel within 48 hours of payment for a full refund.";

  const session = await stripe().checkout.sessions.create(
    {
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id, plan: body.plan } },
      metadata: { user_id: user.id, plan: body.plan, immediate_start_consent: "true" },
      locale: body.locale,
      allow_promotion_codes: true,
      automatic_tax: { enabled: false },
      success_url: `${base}/api/billing/return?status=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/api/billing/return?status=cancelled`,
      ...(env().STRIPE_REQUIRE_TOS === "1" ? { consent_collection: { terms_of_service: "required" as const } } : {}),
      custom_text: { submit: { message: refundNote } },
    },
    { idempotencyKey: `checkout-${user.id}-${body.plan}-${bucket}` },
  );
  return json({ url: session.url, session_id: session.id, amount_eur: PLANS[body.plan].amountCents / 100 });
});

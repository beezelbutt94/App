/**
 * POST /api/billing/checkout  { "plan": "weekly" | "monthly" | "yearly", "device_hash"?: sha256 hex }
 * Returns a Stripe Checkout URL that the app opens in a Custom Tab.
 *
 * Accounts that have never had a trial (on this device) get 7 days free: the card is collected
 * now and first charged on day 8. The webhook also checks the card itself, so a second account
 * with the same card gets no second trial.
 */
import { z } from "zod";
import type Stripe from "stripe";
import { PLANS, TRIAL_DAYS, ensureBilling, ensureCustomer, priceIdFor, stripe } from "../../src/billing/stripe.js";
import { env } from "../../src/env.js";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { db, must, requireUser } from "../../src/supabase.js";

const Body = z.object({
  plan: z.enum(["weekly", "monthly", "yearly"]),
  locale: z.enum(["bg", "en"]).default("bg"),
  // The user ticked "start now" (EU Directive 2011/83 art. 16): required before the service begins.
  immediate_start_consent: z.literal(true),
  // SHA-256 of the per-app Android ID; lets us offer one trial per device without storing the id.
  device_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  // Where Stripe sends the customer back: the Android app (deep link) or the website's account page.
  client: z.enum(["app", "web"]).default("app"),
});

/** Close the customer's other open Checkout sessions, so only the one just shown can still start a subscription. */
async function expireOtherSessions(customer: string, keep: string): Promise<void> {
  try {
    const open = await stripe().checkout.sessions.list({ customer, status: "open", limit: 20 });
    for (const other of open.data) {
      if (other.id !== keep) await stripe().checkout.sessions.expire(other.id);
    }
  } catch (err) {
    // Not fatal: the webhook still cancels and refunds a second live subscription. The sessions also expire on their own.
    console.warn("could not expire older checkout sessions", err instanceof Error ? err.message : err);
  }
}

/**
 * A Checkout Session that can still be paid. Stripe answers a repeated idempotency key with the response it stored the
 * first time, so the session it hands back may since have been expired by a later request (another plan, or the same
 * plan started from the other client). The stored copy is never trusted: the live status is read, and a dead session is
 * replaced under a key derived from it, so a double tap still collapses into one session.
 */
async function payableSession(params: Stripe.Checkout.SessionCreateParams, key: string): Promise<Stripe.Checkout.Session> {
  let idempotencyKey = key;
  // Each hop is one earlier plan switch inside the same ten minutes; five covers ten switches back and forth.
  for (let hop = 0; hop < 5; hop++) {
    const created = await stripe().checkout.sessions.create(params, { idempotencyKey });
    const live = await stripe().checkout.sessions.retrieve(created.id);
    if (live.status === "open" && live.url) return live;
    if (live.status === "complete") {
      // Paid a moment ago in another tab; the webhook records the subscription. Never sell a second one.
      throw new HttpError(409, "already_subscribed", "You already have an active subscription");
    }
    idempotencyKey = `${key}-after-${live.id}`;
  }
  throw new HttpError(503, "billing_unavailable", "Payments are temporarily unavailable. Please try again later.");
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJson(request, Body);
  // Keep the old configuration parseable for other endpoints, but never sell a subscription without consent.
  if (env().STRIPE_REQUIRE_TOS !== "1") {
    throw new HttpError(503, "billing_not_configured", "Payments are not available yet.");
  }

  const active = must(
    await db().from("subscriptions").select("id").eq("user_id", user.id).in("status", ["active", "trialing", "past_due"]),
    "active subscriptions",
  ) as { id: string }[];
  if (active.length) {
    // Prevents double-charging: one live subscription per user. Plan changes go through the portal.
    throw new HttpError(409, "already_subscribed", "You already have an active subscription");
  }

  const eligibility = await db().rpc("trial_available", { p_user: user.id, p_device_hash: body.device_hash ?? "" });
  if (eligibility.error || typeof eligibility.data !== "boolean") {
    throw new HttpError(503, "billing_unavailable", "Payments are temporarily unavailable. Please try again later.");
  }
  const trial = eligibility.data;
  await ensureBilling();
  const customer = await ensureCustomer(user.id, user.email);
  const price = await priceIdFor(body.plan);
  const base = env().PUBLIC_BASE_URL;
  const back = body.client === "web" ? "&client=web" : "";
  // Same user + plan within the same 10 minutes => the same Checkout Session (double taps are harmless).
  const bucket = Math.floor(Date.now() / 600_000);
  // A session stays payable for 31-41 minutes, never for Stripe's default 24 hours: an old tab completed after another
  // purchase would start a second subscription. Fixed per bucket so a retried request keeps identical parameters.
  // (Stripe needs at least 30 minutes after its own creation time; the extra minute covers latency.)
  const expiresAt = (bucket + 1) * 600 + 31 * 60;
  const amount = PLANS[body.plan].amountCents / 100;
  const refundNote = body.locale === "bg"
    ? trial
      ? `${TRIAL_DAYS} дни безплатно, после ${amount.toFixed(2).replace(".", ",")} €. Анулирайте преди края на пробния период и няма да бъдете таксувани; след първото плащане имате 48 часа за пълно възстановяване.`
      : "Можете да анулирате в рамките на 48 часа след плащането и да получите пълно възстановяване."
    : trial
      ? `${TRIAL_DAYS} days free, then €${amount.toFixed(2)}. Cancel before the trial ends and you won't be charged; after the first charge you have 48 hours for a full refund.`
      : "You can cancel within 48 hours of payment for a full refund.";
  const metadata = { user_id: user.id, plan: body.plan, ...(body.device_hash ? { device_hash: body.device_hash } : {}) };

  const params: Stripe.Checkout.SessionCreateParams = {
      mode: "subscription",
      // Stable integration label so retries retain identical Stripe idempotency parameters.
      integration_identifier: "koshiyam-checkout-hirwowta",
      consent_collection: { terms_of_service: "required" },
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: {
        metadata,
        ...(trial
          ? { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } } }
          : {}),
      },
      // The card is always collected, also for a trial, so the trial cannot be farmed without one. A trial takes a card
      // only: the one-trial rule is checked against the card's fingerprint, which Link, SEPA or PayPal do not have.
      payment_method_collection: "always",
      ...(trial ? { payment_method_types: ["card" as const] } : {}),
      expires_at: expiresAt,
      metadata: { ...metadata, immediate_start_consent: "true", trial: String(trial) },
      locale: body.locale,
      allow_promotion_codes: true,
      automatic_tax: { enabled: false },
      success_url: `${base}/api/billing/return?status=success${back}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/api/billing/return?status=cancelled${back}`,
      custom_text: { submit: { message: refundNote } },
  };
  const key = `checkout-${user.id}-${body.plan}-${trial ? "trial" : "paid"}-${body.client}-${bucket}`;
  let session: Stripe.Checkout.Session;
  try {
    session = await payableSession(params, `${key}-tos`);
  } catch (err) {
    // Missing provider configuration is a launch blocker, never permission to remove required consent.
    if (err instanceof HttpError || !(err instanceof Error && /terms of service/i.test(err.message))) throw err;
    throw new HttpError(503, "billing_not_configured", "Payments are not available yet.");
  }
  await expireOtherSessions(customer, session.id);
  return json({ url: session.url, session_id: session.id, amount_eur: amount, trial_days: trial ? TRIAL_DAYS : 0 });
});

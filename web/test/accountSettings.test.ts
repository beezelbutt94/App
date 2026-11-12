import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DELETE_WORD, PLANS, REFUND_WINDOW_MS, parseAccountAction, safeStripeUrl, subscriptionView, type SubscriptionRow } from "../lib/billingPlans";

const NOW = Date.parse("2026-11-12T10:00:00Z");
const row = (change: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  plan: "monthly", status: "active", current_period_end: "2026-12-10T10:00:00Z", cancel_at_period_end: false,
  trial_end: null, initial_paid_at: "2026-11-10T10:00:00Z", refunded_at: null, ...change,
});

describe("subscription plans shown on the website", () => {
  it("show exactly the amounts the API charges", () => {
    const backend = readFileSync(fileURLToPath(new URL("../../backend/src/billing/plans.ts", import.meta.url)), "utf8");
    for (const [code, plan] of Object.entries(PLANS)) {
      const match = new RegExp(`${code}: \\{[^}]*amountCents: (\\d+)`).exec(backend);
      expect(match, code).not.toBeNull();
      expect(Number(match![1]), code).toBe(plan.amountCents);
    }
    expect([...backend.matchAll(/amountCents:/g)]).toHaveLength(Object.keys(PLANS).length);
  });

  it("uses the same 48-hour refund window as the API", () => {
    const backend = readFileSync(fileURLToPath(new URL("../../backend/src/billing/stripe.ts", import.meta.url)), "utf8");
    const match = /REFUND_WINDOW_MS\s*=\s*([^;]+);/.exec(backend);
    expect(match).not.toBeNull();
    // The API writes the window as an arithmetic expression of plain numbers.
    expect(/^[\d\s*_]+$/.test(match![1]!)).toBe(true);
    expect(Function(`"use strict"; return (${match![1]!.replaceAll("_", "")});`)()).toBe(REFUND_WINDOW_MS);
  });
});

describe("what the account page says about a subscription", () => {
  it("reads no row, an ended period or an unknown status as no subscription", () => {
    expect(subscriptionView(null, NOW)).toEqual({ kind: "none" });
    expect(subscriptionView(row({ current_period_end: "2026-11-01T00:00:00Z" }), NOW)).toEqual({ kind: "none" });
    expect(subscriptionView(row({ status: "canceled" }), NOW)).toEqual({ kind: "none" });
    expect(subscriptionView(row({ status: "incomplete" }), NOW)).toEqual({ kind: "none" });
  });

  it("offers the full refund only inside 48 hours of the first payment and never twice", () => {
    expect(subscriptionView(row({ initial_paid_at: "2026-11-10T10:00:01Z" }), NOW)).toMatchObject({ kind: "active", refundable: true });
    expect(subscriptionView(row({ initial_paid_at: "2026-11-10T09:59:59Z" }), NOW)).toMatchObject({ kind: "active", refundable: false });
    expect(subscriptionView(row({ initial_paid_at: "2026-11-12T09:00:00Z", refunded_at: "2026-11-12T09:30:00Z" }), NOW)).toMatchObject({ refundable: false });
    expect(subscriptionView(row({ initial_paid_at: null }), NOW)).toMatchObject({ refundable: false });
  });

  it("shows a trial, a cancellation in progress and a failed payment", () => {
    expect(subscriptionView(row({ status: "trialing", trial_end: "2026-11-17T10:00:00Z", initial_paid_at: null }), NOW))
      .toEqual({ kind: "trial", plan: "monthly", until: "2026-11-17T10:00:00Z", cancelling: false });
    expect(subscriptionView(row({ cancel_at_period_end: true }), NOW)).toMatchObject({ kind: "active", cancelling: true });
    expect(subscriptionView(row({ status: "past_due" }), NOW)).toEqual({ kind: "past_due", plan: "monthly" });
  });
});

describe("account actions", () => {
  it("accepts only the four known actions with their confirmations", () => {
    expect(parseAccountAction({ action: "checkout", plan: "yearly", immediate_start_consent: true })).toEqual({ action: "checkout", plan: "yearly" });
    expect(parseAccountAction({ action: "cancel" })).toEqual({ action: "cancel" });
    expect(parseAccountAction({ action: "portal", extra: 1 })).toEqual({ action: "portal" });
    expect(parseAccountAction({ action: "delete", confirm: DELETE_WORD })).toEqual({ action: "delete" });
  });

  it.each([
    null, [], "cancel", {}, { action: "refund" },
    { action: "checkout", plan: "lifetime", immediate_start_consent: true },
    { action: "checkout", plan: "monthly" },
    { action: "checkout", plan: "monthly", immediate_start_consent: "true" },
    { action: "checkout", plan: "__proto__", immediate_start_consent: true },
    { action: "delete" }, { action: "delete", confirm: "изтрий" }, { action: "delete", confirm: true },
  ])("rejects %j", (body) => { expect(() => parseAccountAction(body)).toThrow(); });
});

describe("opening Stripe", () => {
  it("only follows addresses on Stripe's own hosted pages", () => {
    expect(safeStripeUrl("https://checkout.stripe.com/c/pay/cs_test_1")).toBe("https://checkout.stripe.com/c/pay/cs_test_1");
    expect(safeStripeUrl("https://billing.stripe.com/p/session/test_1")).toBe("https://billing.stripe.com/p/session/test_1");
    for (const bad of ["http://checkout.stripe.com/x", "https://checkout.stripe.com.evil.example/x", "https://evil.example/?u=checkout.stripe.com",
      "javascript:alert(1)", "//checkout.stripe.com/x", "", null, 7, { url: "https://checkout.stripe.com" }]) {
      expect(safeStripeUrl(bad), String(bad)).toBeNull();
    }
  });
});

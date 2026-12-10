/**
 * The subscription plans as the website shows them. The amounts are charged by the API from its own table
 * (backend/src/billing/plans.ts); test/accountSettings.test.ts fails when the two drift apart.
 */
export const PLANS = {
  weekly: { label: "Седмичен", amountCents: 800, period: "на седмица" },
  monthly: { label: "Месечен", amountCents: 2000, period: "на месец" },
  yearly: { label: "Годишен", amountCents: 20000, period: "на година" },
} as const;
export type PlanCode = keyof typeof PLANS;
export const isPlan = (value: unknown): value is PlanCode => typeof value === "string" && Object.hasOwn(PLANS, value);

export const euro = (cents: number) => new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(cents / 100);

export type SubscriptionRow = {
  plan: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean;
  trial_end: string | null; initial_paid_at: string | null; refunded_at: string | null;
};

/** The 48-hour window after the first payment in which cancelling refunds it in full (refund policy). */
export const REFUND_WINDOW_MS = 48 * 3600_000;

export type SubscriptionView =
  | { kind: "none" }
  | { kind: "trial"; plan: string; until: string | null; cancelling: boolean }
  | { kind: "active"; plan: string; until: string | null; cancelling: boolean; refundable: boolean }
  | { kind: "past_due"; plan: string };

/** What the account page says about the newest subscription row. Anything ended or unknown reads as "none". */
export function subscriptionView(row: SubscriptionRow | null, now = Date.now()): SubscriptionView {
  if (!row) return { kind: "none" };
  const ended = row.current_period_end !== null && Date.parse(row.current_period_end) <= now;
  if (row.status === "trialing" && !ended) return { kind: "trial", plan: row.plan, until: row.trial_end ?? row.current_period_end, cancelling: row.cancel_at_period_end };
  if (row.status === "active" && !ended) {
    const paid = row.initial_paid_at ? Date.parse(row.initial_paid_at) : NaN;
    return { kind: "active", plan: row.plan, until: row.current_period_end, cancelling: row.cancel_at_period_end,
      refundable: Number.isFinite(paid) && !row.refunded_at && now - paid <= REFUND_WINDOW_MS };
  }
  if (row.status === "past_due") return { kind: "past_due", plan: row.plan };
  return { kind: "none" };
}

export type AccountAction = { action: "checkout"; plan: PlanCode } | { action: "cancel" } | { action: "portal" } | { action: "delete" };

/** The word a person types to confirm deleting the account. */
export const DELETE_WORD = "ИЗТРИЙ";

/** Validate what the account page sends before anything is forwarded to the API. */
export function parseAccountAction(raw: unknown): AccountAction {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Невалидна заявка.");
  const body = raw as Record<string, unknown>;
  switch (body.action) {
    case "checkout":
      if (!isPlan(body.plan)) throw Error("Избери план.");
      if (body.immediate_start_consent !== true) throw Error("Необходимо е съгласието ти услугата да започне веднага.");
      return { action: "checkout", plan: body.plan };
    case "cancel": return { action: "cancel" };
    case "portal": return { action: "portal" };
    case "delete":
      if (body.confirm !== DELETE_WORD) throw Error(`Напиши ${DELETE_WORD}, за да потвърдиш.`);
      return { action: "delete" };
    default: throw Error("Невалидна заявка.");
  }
}

/** Only Stripe's own hosted pages may be opened with the address the API returns. */
export function safeStripeUrl(value: unknown, action?: "checkout" | "portal"): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.origin === "https://checkout.stripe.com" && action !== "portal") return url.href;
    if (url.origin === "https://billing.stripe.com" && action !== "checkout") return url.href;
    return null;
  } catch { return null; }
}

export const DISPLAYED_ACCOUNT_HEADER = "x-koshiyam-account";
export const unconfirmedAction = "Няма потвърждение за действието. Влез отново и провери състоянието на профила и абонамента си.";
export const cancellationOutcome = (value: unknown) =>
  value === "trial_cancelled" || value === "refund_pending" || value === "cancel_at_period_end";

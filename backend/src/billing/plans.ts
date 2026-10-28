export const PLANS = {
  weekly: { lookupKey: "koshiyam_weekly", amountCents: 800, interval: "week" },
  monthly: { lookupKey: "koshiyam_monthly", amountCents: 2000, interval: "month" },
  yearly: { lookupKey: "koshiyam_yearly", amountCents: 20000, interval: "year" },
} as const;
export type PlanCode = keyof typeof PLANS;

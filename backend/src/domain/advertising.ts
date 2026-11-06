/** Advertising decision only. No SDK, tracking, request or reward grant lives here. */
export type Placement = "landing-footer" | "blog-inline" | "extra-menu-reward";
export type AgeStatus = "verified-adult" | "minor" | "unknown";
export type RoiEvidence = {
  observationDays: number;
  validatedEvents: number;
  realizedNetRevenueEur: number;
  incrementalDeliveryEur: number;
  fraudSupportReserveEur: number;
};
export type AdContext = {
  /** Must come from a trusted server-controlled kill switch, never an HTTP client field. */
  featureEnabled: boolean;
  providerApproved: boolean;
  /** Trusted entitlement status: unresolved subscriptions never receive ads. */
  subscriptionStatus: "free" | "paid" | "unknown";
  ageStatus: AgeStatus;
  consentValid: boolean;
  advertisingOptOut: boolean;
  offline: boolean;
  childDirectedContext: boolean;
  sensitiveContext: boolean;
  route: string;
  placement: Placement;
  /** Server-assigned 0-99 cohort, not a browser-provided field. */
  pilotBucket: number;
  roi: RoiEvidence | null;
  explicitRewardRequest: boolean;
  providerSsvReady: boolean;
};
export type AdDecision =
  | { allowed: true; contributionMargin: number }
  | { allowed: false; reason: string };

export const AD_PILOT_MAX_PERCENT = 5;
export const MIN_OBSERVATION_DAYS = 14;
export const MIN_VALIDATED_EVENTS = 100;
export const MIN_CONTRIBUTION_MARGIN = 0.30;

/** ROI uses verified net settlement, not theoretical gross CPM. */
export function observedMargin(evidence: RoiEvidence | null): number | null {
  if (evidence === null ||
      !Number.isFinite(evidence.observationDays) ||
      evidence.observationDays < MIN_OBSERVATION_DAYS ||
      !Number.isSafeInteger(evidence.validatedEvents) ||
      evidence.validatedEvents < MIN_VALIDATED_EVENTS ||
      ![evidence.realizedNetRevenueEur, evidence.incrementalDeliveryEur,
        evidence.fraudSupportReserveEur].every(Number.isFinite) ||
      evidence.realizedNetRevenueEur <= 0 ||
      evidence.incrementalDeliveryEur < 0 || evidence.fraudSupportReserveEur < 0) return null;
  return (evidence.realizedNetRevenueEur - evidence.incrementalDeliveryEur -
    evidence.fraudSupportReserveEur) / evidence.realizedNetRevenueEur;
}
function allowedLocation(route: string, placement: Placement): boolean {
  const path = (route.split(/[?#]/, 1)[0] || "/").replace(/\/+$/, "") || "/";
  if (placement === "landing-footer") return path === "/" || path === "/en";
  if (placement === "blog-inline")
    return /^\/(?:en\/)?blog\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/i.test(path);
  return path === "/app/extra-options";
}

/** Fail closed until age, consent, provider, placement, economics and owner all agree. */
export function decideAdvertising(input: AdContext): AdDecision {
  const deny = (reason: string): AdDecision => ({ allowed: false, reason });
  if (!input.featureEnabled) return deny("disabled");
  if (!input.providerApproved) return deny("provider_not_approved");
  if (input.subscriptionStatus !== "free") return deny("paid_or_unverified_subscription");
  if (input.ageStatus !== "verified-adult" || input.childDirectedContext)
    return deny("minor_or_unverified_age");
  if (!input.consentValid || input.advertisingOptOut) return deny("no_consent");
  if (input.offline || input.sensitiveContext) return deny("sensitive_or_offline");
  if (!allowedLocation(input.route, input.placement)) return deny("blocked_placement");
  if (!Number.isInteger(input.pilotBucket) || input.pilotBucket < 0 ||
      input.pilotBucket >= AD_PILOT_MAX_PERCENT) return deny("not_in_pilot");
  if (input.placement === "extra-menu-reward" &&
      (!input.explicitRewardRequest || !input.providerSsvReady))
    return deny("reward_not_verified");
  const margin = observedMargin(input.roi);
  if (margin === null || margin < MIN_CONTRIBUTION_MARGIN)
    return deny("unverified_or_negative_roi");
  return { allowed: true, contributionMargin: margin };
}

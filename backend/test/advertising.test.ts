import { describe, expect, it } from "vitest";
import { decideAdvertising, observedMargin, type AdContext } from "../src/domain/advertising.js";

const roi = {
  observationDays: 14,
  validatedEvents: 120,
  realizedNetRevenueEur: 20,
  incrementalDeliveryEur: 9,
  fraudSupportReserveEur: 2,
};
function sample(override: Partial<AdContext> = {}): AdContext {
  return {
    featureEnabled: true,
    providerApproved: true,
    subscriptionStatus: "free",
    ageStatus: "verified-adult",
    consentValid: true,
    advertisingOptOut: false,
    offline: false,
    childDirectedContext: false,
    sensitiveContext: false,
    route: "/",
    placement: "landing-footer",
    pilotBucket: 3,
    roi,
    explicitRewardRequest: false,
    providerSsvReady: false,
    ...override,
  };
}

describe("ad eligibility only for profitable adult, opted-in pilot", () => {
  it("denies when the owner kill switch is off", () => {
    expect(decideAdvertising(sample({ featureEnabled: false }))).toEqual({
      allowed: false, reason: "disabled",
    });
  });
  it("fails closed for minor, unknown age, paid or unknown account and invalid consent", () => {
    for (const flags of [
      { providerApproved: false },
      { ageStatus: "minor" as const },
      { ageStatus: "unknown" as const },
      { childDirectedContext: true },
      { subscriptionStatus: "paid" as const },
      { subscriptionStatus: "unknown" as const },
      { consentValid: false },
      { advertisingOptOut: true },
    ]) expect(decideAdvertising(sample(flags)).allowed).toBe(false);
  });
  it("excludes all sensitive, user account, menu, allergy and admin locations", () => {
    for (const route of ["/app", "/app/login", "/app/signup", "/app/preferences",
      "/app/menus/123", "/app/password-reset", "/admin/login", "/en/app/login", "/blog"]) {
      expect(decideAdvertising(sample({ route })).allowed, route).toBe(false);
    }
    expect(decideAdvertising(sample({ route: "/en" })).allowed).toBe(true);
    expect(decideAdvertising(sample({ route: "/blog/menu-planning", placement: "blog-inline" })).allowed).toBe(true);
    expect(decideAdvertising(sample({ sensitiveContext: true })).allowed).toBe(false);
    expect(decideAdvertising(sample({ offline: true })).allowed).toBe(false);
  });
  it("limits exposure to a 5% server-assigned pilot cohort", () => {
    for (const pilotBucket of [-1, 5, 70, 1.5, NaN])
      expect(decideAdvertising(sample({ pilotBucket })).allowed).toBe(false);
    expect(decideAdvertising(sample({ pilotBucket: 4 })).allowed).toBe(true);
  });
  it("rejects missing, unprofitable, stale or non-finite observed financial evidence", () => {
    for (const invalid of [
      null,
      { ...roi, observationDays: 3 },
      { ...roi, validatedEvents: 80 },
      { ...roi, realizedNetRevenueEur: 0 },
      { ...roi, incrementalDeliveryEur: 16 },
      { ...roi, fraudSupportReserveEur: Infinity },
      { ...roi, incrementalDeliveryEur: -1 },
    ]) expect(decideAdvertising(sample({ roi: invalid })).allowed).toBe(false);
  });
  it("calculates contribution margin using realized net revenue", () => {
    expect(observedMargin(roi)).toBeCloseTo(0.45, 5);
    const result = decideAdvertising(sample());
    expect(result.allowed).toBe(true);
    if (result.allowed) expect(result.contributionMargin).toBeCloseTo(0.45, 5);
  });
  it("allows optional reward offers only with explicit request and provider SSV", () => {
    const offer = { route: "/app/extra-options", placement: "extra-menu-reward" as const };
    expect(decideAdvertising(sample(offer)).allowed).toBe(false);
    expect(decideAdvertising(sample({ ...offer, explicitRewardRequest: true })).allowed).toBe(false);
    expect(decideAdvertising(sample({
      ...offer, explicitRewardRequest: true, providerSsvReady: true,
    })).allowed).toBe(true);
  });
});

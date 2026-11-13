import { describe, expect, it } from "vitest";
import { decideAd, type AdContext } from "../lib/adPolicy";

const freeAdult: AdContext = {
  placement: "public_home_footer", path: "/", format: "compact",
  featureEnabled: true, ownerPilotApproved: true,
  userPlan: "free", viewerAdultVerified: true, childDirectedContext: false,
  adsConsentGranted: true, userOptedOut: false, online: true,
  certifiedConsentPlatformReady: true, providerApproved: true,
  verifiedNetRevenuePerOfferEur: 0.01, incrementalCostPerOfferEur: 0.005,
};
function denied(override: Partial<AdContext>, reason: string) {
  expect(decideAd({ ...freeAdult, ...override })).toEqual({ allowed: false, reason });
}

describe("privacy and cost gated ads (no runtime SDK)", () => {
  it("defaults to no ad unless both owner switches are ON", () => {
    denied({ featureEnabled: false }, "disabled");
    denied({ ownerPilotApproved: false }, "disabled");
  });
  it("never shows ads to paid users, unknown age, or child-directed screens", () => {
    denied({ userPlan: "paid" }, "plan");
    denied({ userPlan: "unknown" }, "plan");
    denied({ viewerAdultVerified: false }, "age");
    denied({ childDirectedContext: true }, "age");
  });
  it("denies unconsented/opted-out users and unknown provider approval", () => {
    denied({ adsConsentGranted: false }, "privacy");
    denied({ certifiedConsentPlatformReady: false }, "privacy");
    denied({ providerApproved: false }, "privacy");
    denied({ userOptedOut: true }, "privacy");
    denied({ online: false }, "offline");
  });
  it("limits small ads to safe public contexts only", () => {
    for (const path of ["/app/login", "/app/signup", "/app/password-reset", "/app", "/app/menus/123", "/admin", "/checkout", "/app/recipe"]) {
      denied({ path }, "surface");
    }
    expect(decideAd({ ...freeAdult, placement: "public_blog_footer", path: "/blog/how-to-save" }).allowed).toBe(true);
  });
  it("does not silently turn on rewarded ads elsewhere", () => {
    denied({ format: "rewarded" }, "surface");
    expect(decideAd({ ...freeAdult, format: "rewarded", placement: "android_rewards", path: "android:benefits" }).allowed).toBe(true);
  });
  it("fails closed for missing, invalid and loss-making revenue", () => {
    denied({ verifiedNetRevenuePerOfferEur: null }, "economics_unknown");
    denied({ incrementalCostPerOfferEur: null }, "economics_unknown");
    denied({ verifiedNetRevenuePerOfferEur: Number.NaN }, "economics_unknown");
    denied({ incrementalCostPerOfferEur: -1 }, "economics_unknown");
    denied({ verifiedNetRevenuePerOfferEur: 0 }, "economics_unknown");
    denied({ incrementalCostPerOfferEur: 0.009 }, "economics_negative");
  });
  it("accepts only the explicit narrow profitable adult pilot case", () => {
    expect(decideAd(freeAdult)).toEqual({ allowed: true, reason: "eligible" });
    // Tests do not activate any ad integration or process an actual reward.
  });
});

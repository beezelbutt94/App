/**
 * Opt-in advertising eligibility. Pure policy only: NEVER loads an ad SDK or
 * sends a network request. Callers must supply server-verified, fresh inputs.
 */
export type AdPlacement =
  | "public_home_footer"
  | "public_blog_footer"
  | "android_discover"
  | "android_rewards";

export type AdContext = {
  placement: AdPlacement;
  path: string;
  format: "compact" | "rewarded";
  featureEnabled: boolean;
  ownerPilotApproved: boolean;
  userPlan: "free" | "paid" | "unknown";
  viewerAdultVerified: boolean;
  childDirectedContext: boolean;
  adsConsentGranted: boolean;
  userOptedOut: boolean;
  online: boolean;
  certifiedConsentPlatformReady: boolean;
  providerApproved: boolean;
  /** Verified revenue after network cut and expected fill/completion, per opportunity. */
  verifiedNetRevenuePerOfferEur: number | null;
  /** Measured incremental cost to serve this offer including fraud/support. */
  incrementalCostPerOfferEur: number | null;
};

/** Negative is a strict deny; use the reason for internal QA, not a visible error. */
export type AdDecision = { allowed: boolean; reason: string };

export const MIN_NET_MARGIN = 0.30;

function allowedSurface({ placement, path, format }: AdContext): boolean {
  if (format === "compact") {
    if (placement === "public_home_footer") return path === "/" || path === "/en";
    if (placement === "public_blog_footer")
      return /^\/(?:en\/)?blog(?:\/[^/?#]+)*\/?$/.test(path);
    return placement === "android_discover" && path === "android:discover";
  }
  return placement === "android_rewards" && path === "android:benefits";
}

/** No eligibility from inferred age, household children, or unverified eCPM. */
export function decideAd(ctx: AdContext): AdDecision {
  if (!ctx.featureEnabled || !ctx.ownerPilotApproved) return { allowed: false, reason: "disabled" };
  if (ctx.userPlan !== "free") return { allowed: false, reason: "plan" };
  if (!ctx.viewerAdultVerified || ctx.childDirectedContext) return { allowed: false, reason: "age" };
  if (!ctx.adsConsentGranted || !ctx.certifiedConsentPlatformReady ||
      ctx.userOptedOut || !ctx.providerApproved) return { allowed: false, reason: "privacy" };
  if (!ctx.online) return { allowed: false, reason: "offline" };
  if (!allowedSurface(ctx)) return { allowed: false, reason: "surface" };
  const revenue = ctx.verifiedNetRevenuePerOfferEur;
  const cost = ctx.incrementalCostPerOfferEur;
  if (revenue === null || cost === null || !Number.isFinite(revenue) ||
      !Number.isFinite(cost) || revenue <= 0 || cost < 0) {
    return { allowed: false, reason: "economics_unknown" };
  }
  if ((revenue - cost) / revenue < MIN_NET_MARGIN) {
    return { allowed: false, reason: "economics_negative" };
  }
  return { allowed: true, reason: "eligible" };
}

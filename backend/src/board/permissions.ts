import type { StaffCapability } from "../domain/staffRoles.js";

/** Unknown actions require an owner-only capability and fail in Zod validation.
 * Reads expose financial aggregates and require billing.read, not merely dashboard.read.
 */
export function boardCapabilityFor(action: string | null): StaffCapability {
  switch (action) {
    case null:
    case "analyse_operations":
      return "billing.read";
    case "review_draft":
      return "recipes.review";
    case "draft_trend":
      return "scrapers.manage";
    default:
      return "staff.manage";
  }
}

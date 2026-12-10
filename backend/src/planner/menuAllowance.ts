import { randomUUID } from "node:crypto";
import { HttpError } from "../http.js";
import { db } from "../supabase.js";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function monthlyAllowance(userId: string) {
  if (process.env.KOSHIYAM_MONTHLY_GENERATIONS !== "1") return null;
  const tester = UUID.test(userId) && userId === process.env.KOSHIYAM_TESTER_USER_ID;
  return { tester, maxFreeDays: tester ? 7 : 3 };
}

const refusals: Record<string, [number, string]> = {
  allowance_exhausted: [402, "Your free menus have been used for this month."],
  share_reward_available: [402, "Share KoShiYam for one more free menu this month."],
  allowance_changed: [409, "Your allowance has changed. Refresh and retry."],
  already_generating: [409, "A menu is already being generated."],
  household_member: [409, "Only your household organiser can generate a menu."],
  rate_limited: [429, "Daily menu limit reached."],
  request_expired: [409, "Refresh and create a new request."],
};

// Missing or incompatible infrastructure must not silently bypass the atomic reservation.
export async function reserveMonthlyMenu(
  request: Request, userId: string, tester: boolean, menu: Record<string, unknown>,
): Promise<{ id: string; created: boolean }> {
  const requestId = request.headers.get("x-menu-request") ?? randomUUID();
  if (!UUID.test(requestId)) throw new HttpError(400, "invalid_request", "Invalid menu request identifier.");
  const { data, error } = await db().rpc("reserve_monthly_menu", {
    p_user: userId,
    p_request: requestId,
    p_tester: tester,
    // Self-attestation. The Web Share API cannot prove delivery to another person.
    p_shared: request.headers.get("x-menu-shared") === "yes",
    p_menu: menu,
  });
  if (!error) {
    if (typeof data?.error === "string" && Object.prototype.hasOwnProperty.call(refusals, data.error)) {
      const [status, message] = refusals[data.error]!;
      throw new HttpError(status, data.error, message);
    }
    if (!data?.error && typeof data?.id === "string" && UUID.test(data.id) && typeof data.created === "boolean") {
      return { id: data.id, created: data.created };
    }
  }
  throw new HttpError(503, "allowance_unavailable", "Menu allowance could not be verified. Try again later.");
}

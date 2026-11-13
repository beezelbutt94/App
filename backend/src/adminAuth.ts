import { HttpError } from "./http.js";
import { db, must, requireUser } from "./supabase.js";

/**
 * The founder's account is the only one that may use the dashboard and its API. It is a constant on purpose: a
 * deployment setting must not be able to add a second dashboard user. Staff roles (tester, moderator) are granted
 * from inside the dashboard and never give access to it.
 */
export const FOUNDER_EMAIL = "bigar1234@gmail.com";

/** Whether `email` is on a comma-separated list, compared whole and case-insensitively. */
export function allowedDashboardEmail(email: string | null | undefined, list: string): boolean {
  return Boolean(email && list.split(",").some((candidate) => candidate.trim().toLowerCase() === email.trim().toLowerCase()));
}

export const isFounderEmail = (email: string | null | undefined): boolean => allowedDashboardEmail(email, FOUNDER_EMAIL);

export interface DashboardAdmin { id: string; email: string }

export async function requireDashboardAdmin(request: Request): Promise<DashboardAdmin> {
  const signedIn = await requireUser(request); // locally verifies the Supabase access JWT
  const { data, error } = await db().auth.admin.getUserById(signedIn.id);
  if (error || !data.user || !data.user.email_confirmed_at ||
      (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now())) {
    throw new HttpError(403, "admin_required", "Dashboard access is restricted");
  }
  if (!isFounderEmail(data.user.email)) throw new HttpError(403, "admin_required", "Dashboard access is restricted");
  // A deleted/revoked session must not remain a dashboard session until its JWT finally expires.
  if (!signedIn.sessionId || must(await db().rpc("board_dashboard_session_live", {
    p_user_id: signedIn.id, p_session_id: signedIn.sessionId,
  }), "dashboard session check") !== true) {
    throw new HttpError(403, "admin_required", "Administrator session is no longer active");
  }
  // The address alone is not enough: the account must also hold the explicit grant tied to its immutable id.
  const grant = must(await db().from("app_admins").select("user_id").eq("user_id", signedIn.id).maybeSingle(),
    "dashboard admin authorization");
  if (!grant) throw new HttpError(403, "admin_required", "Dashboard access is restricted");
  return { id: signedIn.id, email: data.user.email! };
}

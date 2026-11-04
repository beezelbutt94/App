import { HttpError } from "./http.js";
import { db, must, requireUser } from "./supabase.js";

/** Dashboard privileges are distinct from premium app_admins and are email-allowlisted. */
export function allowedDashboardEmail(email: string | null | undefined, list: string): boolean {
  return Boolean(email && list.split(",").some((candidate) => candidate.trim().toLowerCase() === email.trim().toLowerCase()));
}

export async function requireDashboardAdmin(request: Request): Promise<void> {
  const signedIn = await requireUser(request); // locally verifies the Supabase access JWT
  const { data, error } = await db().auth.admin.getUserById(signedIn.id);
  if (error || !data.user || !data.user.email_confirmed_at ||
      (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now())) {
    throw new HttpError(403, "admin_required", "Dashboard access is restricted");
  }
  // Explicit owner fallback matches the current web allowlist. Future accounts must be
  // granted in BOTH the web ADMIN_EMAILS list and the backend DASHBOARD_ADMIN_EMAILS list.
  const allowed = process.env.DASHBOARD_ADMIN_EMAILS ?? "bigar1234@gmail.com";
  if (!allowedDashboardEmail(data.user.email, allowed)) {
    throw new HttpError(403, "admin_required", "Dashboard access is restricted");
  }
  // A deleted/revoked session must not remain a dashboard session until its JWT finally expires.
  if (!signedIn.sessionId || must(await db().rpc("board_dashboard_session_live", {
    p_user_id: signedIn.id, p_session_id: signedIn.sessionId,
  }), "dashboard session check") !== true) {
    throw new HttpError(403, "admin_required", "Administrator session is no longer active");
  }
  const grant = must(await db().from("app_admins").select("user_id").eq("user_id", signedIn.id).maybeSingle(),
    "dashboard admin authorization");
  if (!grant) throw new HttpError(403, "admin_required", "Dashboard access is restricted");
}

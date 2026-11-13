import { HttpError } from "./http.js";
import { canStaff, type StaffCapability, type StaffGrant } from "./domain/staffRoles.js";
import { db, must, requireUser } from "./supabase.js";

/** Dashboard privileges are distinct from premium app_admins and are email-allowlisted. */
export function allowedDashboardEmail(email: string | null | undefined, list: string): boolean {
  return Boolean(email && list.split(",").some((candidate) => candidate.trim().toLowerCase() === email.trim().toLowerCase()));
}

export async function requireDashboardAdmin(
  request: Request,
  capability: StaffCapability | readonly StaffCapability[] = "dashboard.read",
): Promise<void> {
  const signedIn = await requireUser(request); // locally verifies the Supabase access JWT
  const { data, error } = await db().auth.admin.getUserById(signedIn.id);
  if (error || !data.user || !data.user.email_confirmed_at ||
      (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now())) {
    throw new HttpError(403, "admin_required", "Dashboard access is restricted");
  }
  // New staff roles are fail-closed and opt-in until the migration, MFA enrollment and
  // backend action-by-action permissions are accepted. No marker alone grants access.
  if (process.env.STAFF_RBAC_ENABLED === "1") {
    if (signedIn.aal !== "aal2") {
      throw new HttpError(403, "mfa_required", "Two-factor authentication is required");
    }
    const { data: row, error: grantError } = await db().from("staff_access")
      .select("staff_marker,role,active,permissions").eq("user_id", signedIn.id).maybeSingle();
    if (grantError || !row) {
      throw new HttpError(403, "staff_required", "Privileged access is restricted");
    }
    const record = row as {staff_marker: string; role: StaffGrant["role"]; active: boolean; permissions: StaffCapability[]};
    const required: readonly StaffCapability[] = typeof capability === "string" ? [capability] : capability;
    if (!required.length || !required.every(permission => canStaff({
      marker: record.staff_marker, role: record.role, active: record.active,
      permissions: record.permissions, aal: signedIn.aal ?? null,
    }, permission))) {
      throw new HttpError(403, "staff_required", "Insufficient permissions");
    }
    return;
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

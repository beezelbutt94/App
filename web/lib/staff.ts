import { redirect } from "next/navigation";
import { sessionClient } from "./supabase";

/** A marker is a display-only audit identifier, not an authentication factor. */
const MARKER = /^KYM-(?:OWN|STAFF)-[0-9A-F]{16}$/;
const CAPABILITIES = [
  "dashboard.read","users.read","catalog.review","recipes.review","community.moderate",
  "tickets.manage","prices.read","scrapers.read","scrapers.manage","billing.read",
  "billing.grant","staff.manage","platform.shutdown","platform.restore",
] as const;
export type StaffCapability = typeof CAPABILITIES[number];
export type StaffRole = "owner" | "administrator" | "moderator" | "support" | "analyst";
export type StaffIdentity = {
  email: string;
  role: StaffRole;
  marker: string;
  permissions: StaffCapability[];
};

export async function requireStaffMember(): Promise<StaffIdentity> {
  const client = await sessionClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect("/admin/login");
  if (!user.email || !user.email_confirmed_at) redirect("/admin/login?denied=1");
  const { data: rows, error: staffError } = await client.rpc("my_staff_profile");
  if (staffError || !Array.isArray(rows) || rows.length !== 1) redirect("/admin/login?denied=1");
  const row = rows[0] as { staff_marker?: unknown; role?: unknown; permissions?: unknown };
  if (typeof row.staff_marker !== "string" || !MARKER.test(row.staff_marker) ||
    !["owner","administrator","moderator","support","analyst"].includes(String(row.role)) ||
    !Array.isArray(row.permissions) || !row.permissions.every(c => CAPABILITIES.includes(c))) {
    redirect("/admin/login?denied=1");
  }
  // Browser session JWTs can outlive sign-out/revocation. Validate the current session
  // against auth.sessions in a narrowly scoped SECURITY DEFINER RPC before privilege checks.
  const { data: live, error: liveError } = await client.rpc("staff_session_live");
  if (liveError || live !== true) redirect("/admin/login?denied=1");
  return {
    email: user.email,
    role: row.role as StaffRole,
    marker: row.staff_marker,
    permissions: row.permissions as StaffCapability[],
  };
}

/** Fail closed before showing a privileged dashboard or accepting a server action. */
export async function requireStaff(capability: StaffCapability): Promise<StaffIdentity> {
  const grant = await requireStaffMember();
  const client = await sessionClient();
  const { data: assurance, error: mfaError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (mfaError || assurance?.currentLevel !== "aal2") redirect("/admin/mfa");
  const { data: allowed, error } = await client.rpc("staff_can", { p_capability: capability });
  if (error || allowed !== true) redirect("/admin/login?denied=1");
  return grant;
}

export async function requireOwner(capability: "staff.manage" | "billing.grant" | "platform.shutdown" | "platform.restore"): Promise<StaffIdentity> {
  const grant = await requireStaff(capability);
  if (grant.role !== "owner") redirect("/admin/login?denied=1");
  return grant;
}

import { redirect } from "next/navigation";
import { isAdmin } from "./adminAccess";
import { sessionClient } from "./supabase";
import { requireStaff, type StaffRole, type StaffCapability } from "./staff";

export { adminEmails, isAdmin } from "./adminAccess";

/** Every privileged operation requires a verified session and an explicit grant tied to its immutable user ID. */
export async function requireAdmin(capability: StaffCapability = "billing.read"): Promise<{ email: string; role?: StaffRole; marker?: string }> {
  if (process.env.STAFF_RBAC_ENABLED === "1") {
    const staff = await requireStaff(capability);
    return { email: staff.email, role: staff.role, marker: staff.marker };
  }
  const supabase = await sessionClient();
  const { data, error: authError } = await supabase.auth.getUser();
  const user = data.user;
  if (authError || !user) redirect("/admin/login");
  if (!user.email || !user.email_confirmed_at || !isAdmin(user.email)) redirect("/admin/login?denied=1");
  // This RPC checks auth.uid() itself; the website never needs a service-role credential.
  const { data: granted, error } = await supabase.rpc("am_i_admin");
  if (error || granted !== true) redirect("/admin/login?denied=1");
  return { email: user.email };
}

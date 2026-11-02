import { redirect } from "next/navigation";
import { isAdmin } from "./adminAccess";
import { serviceClient, sessionClient } from "./supabase";

export { adminEmails, isAdmin } from "./adminAccess";

/** Every privileged operation requires a verified session and an explicit grant tied to its immutable user ID. */
export async function requireAdmin(): Promise<{ email: string }> {
  const supabase = await sessionClient();
  const { data, error: authError } = await supabase.auth.getUser();
  const user = data.user;
  if (authError || !user) redirect("/admin/login");
  if (!user.email || !user.email_confirmed_at || !isAdmin(user.email)) redirect("/admin/login?denied=1");
  const { data: granted, error } = await serviceClient().rpc("is_app_admin", { uid: user.id });
  if (error || granted !== true) redirect("/admin/login?denied=1");
  return { email: user.email };
}

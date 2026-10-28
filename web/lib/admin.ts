import { redirect } from "next/navigation";
import { isAdmin } from "./adminAccess";
import { sessionClient } from "./supabase";

export { adminEmails, isAdmin } from "./adminAccess";

/** Gate for every admin page and route: signed in AND on the allowlist with a confirmed e-mail. */
export async function requireAdmin(): Promise<{ email: string }> {
  const supabase = await sessionClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) redirect("/admin/login");
  if (!user.email || !user.email_confirmed_at || !isAdmin(user.email)) redirect("/admin/login?denied=1");
  return { email: user.email };
}

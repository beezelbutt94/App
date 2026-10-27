import { redirect } from "next/navigation";
import { sessionClient } from "./supabase";

/** Comma-separated allowlist; defaults to the owner account. */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "bigar1234@gmail.com").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isAdmin(email: string | null | undefined): boolean {
  return !!email && adminEmails().includes(email.toLowerCase());
}

/** Gate for every admin page and route: signed in AND on the allowlist with a confirmed e-mail. */
export async function requireAdmin(): Promise<{ email: string }> {
  const supabase = await sessionClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) redirect("/admin/login");
  if (!user.email || !user.email_confirmed_at || !isAdmin(user.email)) redirect("/admin/login?denied=1");
  return { email: user.email };
}

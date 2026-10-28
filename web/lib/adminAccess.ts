/** Who may see the admin dashboard. Pure functions, shared by the proxy (edge) and the pages (server). */

/** Comma-separated allowlist; defaults to the owner account. */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "bigar1234@gmail.com").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isAdmin(email: string | null | undefined): boolean {
  return !!email && adminEmails().includes(email.toLowerCase());
}

/** Admin paths that need a signed-in administrator; the sign-in flow itself must stay reachable. */
export function isProtectedAdminPath(pathname: string): boolean {
  if (pathname !== "/admin" && !pathname.startsWith("/admin/")) return false;
  return !["/admin/login", "/admin/auth/", "/admin/sign-out"].some((open) => pathname === open || pathname.startsWith(open.endsWith("/") ? open : `${open}/`));
}

export type AdminUser = { email?: string | null; email_confirmed_at?: string | null } | null | undefined;

/** Where the proxy sends a request for a protected admin path, or null to let it through. */
export function adminGate(pathname: string, user: AdminUser): string | null {
  if (!isProtectedAdminPath(pathname)) return null;
  if (!user) return "/admin/login";
  if (!user.email_confirmed_at || !isAdmin(user.email)) return "/admin/login?denied=1";
  return null;
}

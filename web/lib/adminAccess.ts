/** Who may see the admin dashboard. Pure functions, shared by the proxy (edge) and the pages (server). */

/**
 * The dashboard belongs to the founder alone. A constant on purpose: a deployment setting must not be able to add a
 * second dashboard user (the API enforces the same, backend/src/adminAuth.ts). Staff roles are granted in the dashboard.
 */
export const FOUNDER_EMAIL = "bigar1234@gmail.com";
export function adminEmails(): string[] {
  return [FOUNDER_EMAIL];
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

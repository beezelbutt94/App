/**
 * Host-based routing: one Next.js project serves both
 *   koshiyam.app        -> landing page and legal documents
 *   admin.koshiyam.app  -> the admin dashboard (app/(admin)/admin/*)
 * Preview and local hosts can reach /admin directly for testing.
 */
export type RouteDecision = { kind: "next" } | { kind: "rewrite"; path: string } | { kind: "not_found" };

export function isAdminHost(host: string): boolean {
  return host.split(":")[0]!.toLowerCase() === "admin.koshiyam.app";
}

function isDevHost(host: string): boolean {
  const name = host.split(":")[0]!.toLowerCase();
  return name === "localhost" || name === "127.0.0.1" ||
    (process.env.ALLOW_ADMIN_PREVIEW === "1" && name.endsWith(".vercel.app"));
}

export function routeFor(host: string, pathname: string): RouteDecision {
  // The staff-only hostname must never expose public downloads, user app screens, or marketing pages.
  // This is defense in depth: authentication and database grants still enforce actual permissions.
  if (isAdminHost(host)) {
    if (pathname === "/app" || pathname.startsWith("/app/") ||
        pathname === "/download" || pathname.startsWith("/download/")) return { kind: "not_found" };
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return { kind: "next" };
    if (pathname.startsWith("/_next/") || pathname === "/favicon.ico") return { kind: "next" };
    return { kind: "rewrite", path: `/admin${pathname === "/" ? "" : pathname}` };
  }
  if (pathname === "/download/koshiyam.apk" || pathname === "/download/koshiyam.json") return { kind: "next" };
  // Never serve staff endpoints from the public website or production preview hosts.
  if ((pathname === "/admin" || pathname.startsWith("/admin/")) && !isDevHost(host))
    return { kind: "not_found" };
  return { kind: "next" };
}


/**
 * Host-based routing: one Next.js project serves both
 *   viraltrending.online        -> landing page and legal documents
 *   admin.viraltrending.online  -> the admin dashboard (app/(admin)/admin/*)
 * Preview and local hosts can reach /admin directly for testing.
 */
export type RouteDecision = { kind: "next" } | { kind: "rewrite"; path: string } | { kind: "not_found" };

export function isAdminHost(host: string): boolean {
  return host.split(":")[0]!.toLowerCase().startsWith("admin.");
}

function isDevHost(host: string): boolean {
  const name = host.split(":")[0]!.toLowerCase();
  return name === "localhost" || name === "127.0.0.1" || name.endsWith(".vercel.app");
}

export function routeFor(host: string, pathname: string): RouteDecision {
  // Public download assets must never be rewritten into the authenticated dashboard.
  if (pathname === "/download/koshiyam.apk" || pathname === "/download/koshiyam.json") return { kind: "next" };
  if (isAdminHost(host)) {
    if (pathname.startsWith("/admin")) return { kind: "next" };
    if (pathname.startsWith("/_next") || pathname === "/favicon.ico") return { kind: "next" };
    return { kind: "rewrite", path: `/admin${pathname === "/" ? "" : pathname}` };
  }
  // Keep the dashboard off the public domain.
  if (pathname.startsWith("/admin") && !isDevHost(host)) return { kind: "not_found" };
  return { kind: "next" };
}


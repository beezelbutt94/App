/**
 * Host-based routing: one Next.js project serves both
 *   koshiyam.app        -> landing page and legal documents
 *   admin.koshiyam.app  -> the admin dashboard (app/(admin)/admin/*)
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

/**
 * No page has a backslash in its path. Requests such as `/en%5C` or `/%5C%5C%5C` (scanners probing
 * for path tricks) otherwise reach the server's page lookup and fail with HTTP 500.
 */
function hasBackslash(pathname: string): boolean {
  return pathname.includes("\\") || /%5c/i.test(pathname);
}

export function routeFor(host: string, pathname: string): RouteDecision {
  if (hasBackslash(pathname)) return { kind: "not_found" };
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


/**
 * Host-based routing: one Next.js project serves both
 *   koshiyam.app        -> landing page and legal documents
 *   admin.koshiyam.app  -> the admin dashboard (app/(admin)/admin/*)
 * The old viraltrending.online hosts redirect permanently to the same path on koshiyam.app.
 * Preview and local hosts can reach /admin directly for testing.
 */
export type RouteDecision =
  | { kind: "next" }
  | { kind: "rewrite"; path: string }
  | { kind: "redirect"; url: string }
  | { kind: "not_found" };

const OLD_DOMAIN = "viraltrending.online";
const NEW_DOMAIN = "koshiyam.app";

/** The koshiyam.app host for an old viraltrending.online host (www. and the apex both map to the apex), else null. */
export function movedHost(host: string): string | null {
  const name = host.split(":")[0]!.toLowerCase();
  if (name === OLD_DOMAIN || name === `www.${OLD_DOMAIN}`) return NEW_DOMAIN;
  if (name.endsWith(`.${OLD_DOMAIN}`)) return `${name.slice(0, -OLD_DOMAIN.length)}${NEW_DOMAIN}`;
  return null;
}

export function isAdminHost(host: string): boolean {
  return host.split(":")[0]!.toLowerCase().startsWith("admin.");
}

function isDevHost(host: string): boolean {
  const name = host.split(":")[0]!.toLowerCase();
  return name === "localhost" || name === "127.0.0.1" || name.endsWith(".vercel.app");
}

export function routeFor(host: string, pathname: string, search = ""): RouteDecision {
  // Public download assets must never be rewritten into the authenticated dashboard, and keep working on every
  // host so an old app's update link never breaks.
  if (pathname === "/download/koshiyam.apk" || pathname === "/download/koshiyam.json") return { kind: "next" };
  const moved = movedHost(host);
  if (moved) return { kind: "redirect", url: `https://${moved}${pathname}${search}` };
  if (isAdminHost(host)) {
    if (pathname.startsWith("/admin")) return { kind: "next" };
    if (pathname.startsWith("/_next") || pathname === "/favicon.ico") return { kind: "next" };
    return { kind: "rewrite", path: `/admin${pathname === "/" ? "" : pathname}` };
  }
  // Keep the dashboard off the public domain.
  if (pathname.startsWith("/admin") && !isDevHost(host)) return { kind: "not_found" };
  return { kind: "next" };
}


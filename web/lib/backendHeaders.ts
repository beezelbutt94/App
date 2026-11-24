import { getVercelOidcToken } from "@vercel/oidc";

/** Server-side API forwarding. Deployment identity supplements the user's own session. */
export async function backendHeaders(base: string, accessToken: string, json = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
  const configured = process.env.PREVIEW_API_TRUSTED_ORIGIN;
  if (process.env.VERCEL_ENV !== "preview" || !configured) return headers;

  const target = new URL(base);
  const trusted = new URL(configured);
  if (target.origin !== trusted.origin || target.protocol !== "https:" ||
      !target.hostname.endsWith(".vercel.app") || target.username || target.password || target.port ||
      trusted.pathname !== "/" || trusted.search || trusted.hash || trusted.username || trusted.password ||
      target.hostname.endsWith(".")) {
    throw new Error("Unapproved Preview API identity target");
  }
  const token = await getVercelOidcToken();
  if (!token) throw new Error("Preview service identity unavailable");
  headers["x-vercel-trusted-oidc-idp-token"] = token;
  return headers;
}

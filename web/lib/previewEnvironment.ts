const PRODUCTION_PROJECT = "vrmcostsvticqtyqycky";

type Environment = Record<string, string | undefined>;

/** Preview builds must have an explicit, isolated data and API configuration. */
export function validatePreviewEnvironment(environment: Environment): void {
  if (environment.VERCEL_ENV !== "preview") return;
  const supabase = secureUrl(environment.NEXT_PUBLIC_SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL");
  if (!supabase.hostname.endsWith(".supabase.co") || supabase.hostname === `${PRODUCTION_PROJECT}.supabase.co`) {
    throw new Error("Preview must use an isolated Supabase project");
  }
  const key = environment.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!key) throw new Error("Preview requires NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!key.startsWith("sb_publishable_")) {
    let claims: { role?: string; ref?: string };
    try { claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")); }
    catch { throw new Error("Preview requires a publishable or legacy anon key"); }
    if (claims.role !== "anon" || claims.ref !== supabase.hostname.split(".")[0]) {
      throw new Error("Preview anon key must belong to the isolated project");
    }
  }
  for (const name of ["API_BASE_URL", "ADMIN_API_BASE_URL"]) {
    const url = secureUrl(environment[name], name);
    if (url.hostname === "koshiyam.app" || url.hostname.endsWith(".koshiyam.app")) {
      throw new Error(`Preview ${name} must not point to production`);
    }
  }
}

function secureUrl(value: string | undefined, name: string): URL {
  let url: URL;
  try { url = new URL(value?.trim() ?? ""); }
  catch { throw new Error(`Preview requires ${name}`); }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash || url.hostname.endsWith(".")) {
    throw new Error(`Preview ${name} must be an HTTPS origin`);
  }
  return url;
}

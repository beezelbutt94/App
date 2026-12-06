import { qaDb } from "./deployment";

const api = "https://koshiyam-api-git-fix-backend-npm-script-approval-bigar1234-7811.vercel.app";
const trusted = "x-vercel-trusted-oidc-idp-token";
export function qaTransportEnabled() {
  return process.env.KOSHIYAM_QA_OIDC === "1"
    && process.env.VERCEL_ENV === "preview"
    && (!process.env.VERCEL_TARGET_ENV || process.env.VERCEL_TARGET_ENV === "preview")
    && process.env.VERCEL_GIT_COMMIT_REF === "fix/backend-npm-script-approval"
    && process.env.KSY_PUBLIC_MODE === "qa" && process.env.KSY_PUBLIC_DB_ORIGIN === qaDb
    && process.env.KSY_PUBLIC_API_ORIGIN === api && process.env.API_BASE_URL === api
    && process.env.ADMIN_API_BASE_URL === api && process.env.NEXT_PUBLIC_SUPABASE_URL === qaDb;
}

// Same per-request storage key as @vercel/oidc 4.0.7 getContext(). No
// caller-supplied Request header, build token, CLI credential or file fallback.
type Context = { get?: () => { headers?: Record<string, unknown> } | undefined };

function platformToken(): string | undefined {
  try {
    const ctx = (globalThis as unknown as Record<symbol, Context | undefined>)[Symbol.for("@vercel/request-context")];
    const token = ctx?.get?.()?.headers?.["x-vercel-oidc-token"];
    if (typeof token !== "string" || token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return;
    const c = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    // These checks limit what we send. Vercel verifies the signature and
    // enforces trust at the destination. This token never identifies an app user.
    if (c.project_id !== "prj_UVO4NnlinXLeENVoCuAkkiAWTGIq" || c.environment !== "preview"
      || !["https://oidc.vercel.com", "https://oidc.vercel.com/bigar1234-7811"].includes(c.iss)
      || c.aud !== "https://vercel.com/bigar1234-7811"
      || (process.env.VERCEL_DEPLOYMENT_ID && c.deployment_id !== process.env.VERCEL_DEPLOYMENT_ID)
      || !Number.isSafeInteger(c.exp) || c.exp <= Date.now() / 1000) return;
    return token;
  } catch { return; }
}

type Issue = "missing_identity" | "invalid_target" | "redirect" | "unreachable";
class TransportError extends Error {
  constructor(readonly issue: Issue) { super("QA API transport unavailable"); }
}

export async function qaApiFetch(url: string, init: RequestInit) {
  if (!qaTransportEnabled()) {
    if (process.env.VERCEL_ENV === "preview" && process.env.KOSHIYAM_QA_OIDC === "1") {
      throw new TransportError("invalid_target");
    }
    return fetch(url, init);
  }
  const target = new URL(url);
  if (target.origin !== api || !url.startsWith(api + "/api/") || target.username || target.password
      || !target.pathname.startsWith("/api/") || target.hash) throw new TransportError("invalid_target");
  const token = platformToken();
  if (!token) throw new TransportError("missing_identity");
  try {
    const headers = new Headers(init.headers);
    headers.set(trusted, token);
    const response = await fetch(url, { ...init, headers, cache: "no-store", redirect: "manual",
      credentials: "omit", signal: init.signal ?? AbortSignal.timeout(15000) });
    if (response.status >= 300 && response.status < 400) throw new TransportError("redirect");
    return response;
  } catch (e) {
    if (e instanceof TransportError) throw e;
    throw new TransportError("unreachable");
  }
}

// Never forward caller query strings, headers, auth cookies, upstream errors
// or raw response bodies through the probe.
export async function probeQaApi() {
  if (!qaTransportEnabled()) return { transport: "disabled" };
  try {
    const r = await qaApiFetch(api + "/api/health", { method: "GET" });
    if (r.status === 401 || r.status === 403) return { transport: "denied", status: r.status };
    if (!r.ok) return { transport: "http_error", status: r.status };
    const json = await r.json().catch(() => null);
    if (json?.ok !== true || json.planner?.mode !== "library" || !json.price_data_fresh
        || typeof json.price_data_fresh !== "object" || Array.isArray(json.price_data_fresh)) {
      return { transport: "invalid_health" };
    }
    return { transport: "reachable" };
  } catch (e) {
    return { transport: e instanceof TransportError ? e.issue : "unreachable" };
  }
}

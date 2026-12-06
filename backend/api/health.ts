/** GET /api/health — liveness, data freshness per chain and whether the AI can answer (used by uptime monitoring). */
import {pairDevice} from "../src/devicePairing.js";
import { gatewayStatus, providers } from "../src/ai/client.js";
import { env } from "../src/env.js";
import { handle, json } from "../src/http.js";
import { reportError } from "../src/observability.js";
import { LIBRARY } from "../src/library/recipes.js";
import { db, must } from "../src/supabase.js";
import { adminDashboard, adminAction, adminFinance, adminUsers } from "../src/adminApi.js";
import { boardAdmin } from "../src/board/admin.js";
import { currentVersionPolicy } from "../src/version.js";
import { matchStore } from "../src/storeMatch.js";
import { catalogManifest, catalogChanges, catalogVersion } from "../src/catalogApi.js";

// The original URL may survive a Vercel rewrite; the fixed operation also covers
// runtimes exposing the rewritten destination URL. Both use the same user auth.
function isStoreMatch(request: Request): boolean {
  const url = new URL(request.url);
  return url.pathname === "/api/stores/match" || ["store_match", "store-match"].includes(url.searchParams.get("operation") ?? "");
}

/** Shared read-only catalog routes; never add separate Vercel function entrypoints. */
function catalogRoute(request: Request): Promise<Response> | null {
  const url = new URL(request.url);
  const operation = url.searchParams.get("operation");
  const endpoint = url.pathname === "/api/catalog/manifest" || operation === "catalog_manifest" ? catalogManifest
    : url.pathname === "/api/catalog/changes" || operation === "catalog_changes" ? catalogChanges
    : url.pathname === "/api/catalog/version" || operation === "catalog_version" ? catalogVersion
    : null;
  if (!endpoint) return null;
  // A Vercel rewrite adds the 'operation' dispatch key. Remove only that key,
  // not the user's limit/cursor/version_id parameters or Authorization header.
  url.searchParams.delete("operation");
  return endpoint(new Request(url, request));
}

export async function GET(request: Request): Promise<Response> {
  if (new URL(request.url).pathname === "/api/auth/pair" || new URL(request.url).searchParams.get("operation") === "device_pair") return json({error:{code:"method_not_allowed"}},405,{allow:"POST"});
  if (isStoreMatch(request)) return json({ error: { code: "method_not_allowed" } }, 405, { allow: "POST" });
  const catalog = catalogRoute(request);
  if (catalog) return catalog;
  // Authenticated admin requests reuse this function to keep the deployment within
  // Vercel Hobby\'s 12-function limit. Public health responses are unchanged.
  const params = new URL(request.url).searchParams;
  if (params.get("admin") === "dashboard") return adminDashboard(request);
  if (params.get("admin") === "users") return adminUsers(request);
  if (params.get("admin") === "finance") return adminFinance(request);
  if (params.get("admin") === "board") return boardAdmin(request);
  // GET /api/version is rewritten here (vercel.json) for the same function limit; installed apps keep that path.
  if (params.has("version") || new URL(request.url).pathname === "/api/version") return versionPolicy(request);
  return publicHealth();
}

const versionPolicy = handle(async (_request: Request) => json(await currentVersionPolicy(), 200, { "cache-control": "public, max-age=300" }));

/** Public liveness: a structured 503 (never a raw crash) when the database or configuration is down, so uptime
 * monitors alert on it and the failure is recorded. */
async function publicHealth(): Promise<Response> {
  try {
    const rows = must(await db().from("chains").select("code").order("code"), "load chains") as { code: string }[];
    const chains = rows.map((r) => r.code);
    const [fresh, gateway] = await Promise.all([
      Promise.all(chains.map((c) => db().rpc("chain_data_fresh", { p_chain: c, p_max_age_hours: 48 }))),
      gatewayStatus(),
    ]);
    return json({
      ok: true,
      time: new Date().toISOString(),
      price_data_fresh: Object.fromEntries(chains.map((c, i) => [c, fresh[i]?.data === true])),
      ai: { providers: providers(), gateway },
      planner: { mode: env().PLANNER, library_recipes: LIBRARY.length },
    });
  } catch (err) {
    await reportError(err, { route: "/api/health" }).catch(() => undefined);
    return json({ ok: false, time: new Date().toISOString(), error: { code: "unavailable" } }, 503);
  }
}

/** Shared entrypoint preserves user authentication for store matching and admin auth for dashboard actions. */
export function POST(request: Request): Promise<Response> {
  if (new URL(request.url).pathname === "/api/auth/pair" || new URL(request.url).searchParams.get("operation") === "device_pair") return pairDevice(request);
  if (isStoreMatch(request)) return matchStore(request);
  return new URL(request.url).searchParams.get("admin") === "board" ? boardAdmin(request) : adminAction(request);
}


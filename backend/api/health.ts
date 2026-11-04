/** GET /api/health — liveness, data freshness per chain and whether the AI can answer (used by uptime monitoring). */
import { gatewayStatus, providers } from "../src/ai/client.js";
import { env } from "../src/env.js";
import { json } from "../src/http.js";
import { LIBRARY } from "../src/library/recipes.js";
import { db, must } from "../src/supabase.js";
import { adminDashboard, adminAction } from "../src/adminApi.js";
import { boardAdmin } from "../src/board/admin.js";
import { matchStore } from "../src/storeMatch.js";

export async function GET(request: Request): Promise<Response> {
  // Authenticated admin requests reuse this function to keep the deployment within
  // Vercel Hobby\'s 12-function limit. Public health responses are unchanged.
  if (new URL(request.url).searchParams.get("admin") === "dashboard") return adminDashboard(request);
  if (new URL(request.url).searchParams.get("admin") === "board") return boardAdmin(request);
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
}

/** Dashboard actions share the same deployed function; all actions verify the admin JWT. */
export const POST = (request: Request) => {
  const query = new URL(request.url).searchParams;
  if (query.get("operation") === "store-match") return matchStore(request);
  return query.get("admin") === "board" ? boardAdmin(request) : adminAction(request);
};

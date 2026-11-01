/** GET /api/health — liveness, data freshness per chain and whether the AI can answer (used by uptime monitoring). */
import { gatewayStatus, providers } from "../src/ai/client.js";
import { env } from "../src/env.js";
import { json } from "../src/http.js";
import { LIBRARY } from "../src/library/recipes.js";
import { db, must } from "../src/supabase.js";

export async function GET(): Promise<Response> {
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

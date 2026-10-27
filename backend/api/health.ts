/** GET /api/health — liveness plus data freshness per chain (used by uptime monitoring). */
import { json } from "../src/http.js";
import { db, must } from "../src/supabase.js";

export async function GET(): Promise<Response> {
  const rows = must(await db().from("chains").select("code").order("code"), "load chains") as { code: string }[];
  const chains = rows.map((r) => r.code);
  const fresh = await Promise.all(chains.map((c) => db().rpc("chain_data_fresh", { p_chain: c, p_max_age_hours: 48 })));
  return json({
    ok: true,
    time: new Date().toISOString(),
    price_data_fresh: Object.fromEntries(chains.map((c, i) => [c, fresh[i]?.data === true])),
  });
}

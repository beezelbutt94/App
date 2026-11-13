// Brochures agent, run daily by .github/workflows/brochures.yml.
//   npx tsx scripts/brochures/run.ts [--dry-run]
// For each chain: search the chain's own site for its brochure page, read the validity window, add new brochures to
// media_library (kind 'brochure', published, linked to the official page) and archive every brochure whose window has
// ended. Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TINYFISH_API_KEY.
import { createClient } from "@supabase/supabase-js";
import { readPage, search, type SearchHit } from "../../src/blog/sources.ts";
import { CHAIN_HOSTS } from "../../src/onlineSearch.ts";
import { CHAIN_NAMES, chainOfUrl, parseValidity, pickBrochures, sofiaToday, weeklyBrochurePage, type Brochure } from "../../src/brochures.ts";

const dryRun = process.argv.includes("--dry-run");

async function main() {
  const key = process.env.TINYFISH_API_KEY?.trim();
  const url = process.env.SUPABASE_URL, secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !url || !secret) throw new Error("TINYFISH_API_KEY, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  const db = createClient(url, secret, { auth: { persistSession: false } });
  const today = sofiaToday();

  // 1. Archive what has expired, so the tab never shows an old brochure.
  if (!dryRun) {
    const { data, error } = await db.from("media_library").update({ status: "archived", reviewed_at: new Date().toISOString() })
      .eq("kind", "brochure").eq("status", "published").lt("valid_to", today).select("id");
    if (error) throw new Error(`archive: ${error.message}`);
    console.log(`archived ${data?.length ?? 0} expired brochures`);
  }

  // 2. Find the current ones on each chain's own site.
  const found: Brochure[] = [];
  for (const [chain, host] of Object.entries(CHAIN_HOSTS)) {
    const name = CHAIN_NAMES[chain] ?? chain;
    const hits: SearchHit[] = [];
    for (const q of [`${name} брошура site:${host}`, `${name} актуални предложения валидни от до site:${host}`]) {
      try {
        for (const h of await search(q, key)) if (!hits.some((x) => x.url === h.url)) hits.push(h);
      } catch (err) {
        console.warn(`${chain}: search skipped (${(err as Error).message})`);
      }
    }
    // Dates are often only on the page itself: read the chain's own pages whose result shows none.
    for (const h of hits.slice(0, 6)) {
      if (chainOfUrl(h.url) !== chain || parseValidity(`${h.title} ${h.snippet}`, today)) continue;
      try { h.snippet = `${h.snippet} ${(await readPage(h.url)).slice(0, 4000)}`; } catch { /* keep the search snippet */ }
    }
    const dated = pickBrochures(hits, chain, today);
    const chosen = dated.length ? dated : [weeklyBrochurePage(hits, chain, today)].filter((b): b is Brochure => b !== null);
    for (const b of chosen) if (!found.some((f) => f.url === b.url && f.validFrom === b.validFrom)) found.push(b);
    console.log(`${chain}: ${chosen.length ? chosen.map((b) => `${b.validFrom}..${b.validTo}`).join(", ") : "nothing current found"}`);
  }
  console.log(`found ${found.length} current brochures`);
  if (dryRun) { console.log(JSON.stringify(found, null, 2)); return; }

  // 3. Add the new ones (one row per page and validity window), owned by the founder account.
  const { data: owner } = await db.from("app_admins").select("user_id").limit(1).maybeSingle();
  if (!owner) throw new Error("no admin profile to own the brochure rows");
  let added = 0;
  for (const b of found) {
    const { data: existing } = await db.from("media_library").select("id").eq("kind", "brochure").eq("source_url", b.url).eq("valid_from", b.validFrom).limit(1);
    if (existing?.length) continue;
    const { error } = await db.from("media_library").insert({
      kind: "brochure", title: b.title, source_url: b.url, source_label: `${CHAIN_NAMES[b.chain] ?? b.chain} (официален сайт)`,
      description: "Седмична брошура от официалния сайт на веригата. Отвори я, за да видиш всички оферти.",
      valid_from: b.validFrom, valid_to: b.validTo, status: "published", created_by: owner.user_id, reviewed_at: new Date().toISOString(),
    });
    if (error) console.warn(`${b.chain}: ${error.message}`); else added++;
  }
  console.log(`added ${added} new brochures`);
}

main().catch((err) => { console.error((err as Error).message); process.exit(1); });

// Brochures agent. Not scheduled since 21 December 2026: .github/workflows/brochures.yml runs it only when started by hand.
//   npx tsx scripts/brochures/run.ts [--dry-run]
// For each chain: search the chain's own site for its brochure page, read the validity window, add new brochures to
// media_library (kind 'brochure', published, linked to the official page) and archive every brochure whose window has
// ended. Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TINYFISH_API_KEY.
import { createClient } from "@supabase/supabase-js";
import { htmlToText, search, type SearchHit } from "../../src/blog/sources.ts";
import { directoryIssues, readRetailHtml, pickBrochures, sofiaToday, type Brochure, type BrochureHit, type Period } from "../../src/brochures.ts";
import { CHAINS, STORES, issueLink, evidenceLabel } from "../../src/brochure-sources.ts";

const dryRun = process.argv.includes("--dry-run");

/** Each chain's own website: brochures are looked for there and nowhere else. */
const CHAIN_HOSTS: Record<string, string> = {
  lidl: "lidl.bg",
  kaufland: "kaufland.bg",
  billa: "billa.bg",
  fantastico: "fantastico.bg",
  tmarket: "tmarket.bg",
  cba: "cba.bg",
  metro: "metro.bg",
};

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
  for (const chain of CHAINS) {
    const host = CHAIN_HOSTS[chain]!;
    const name = STORES[chain].name;
    const hits: SearchHit[] = [];
    for (const q of [`${name} брошура site:${host}`, `${name} актуални предложения валидни от до site:${host}`]) {
      try {
        for (const h of await search(q, key)) if (!hits.some((x) => x.url === h.url)) hits.push(h);
      } catch (err) {
        console.warn(`${chain}: search skipped (${(err as Error).message})`);
      }
    }
    // Search discovers URLs only. Fetch the issue itself; a redirect to the homepage or another
    // issue must not lend that destination's dates to the original link.
    const candidates = new Map<string, {url: string; window?: Period}>();
    const directory = STORES[chain].directory;
    try {
      const html = await readRetailHtml(directory);
      for (const entry of directoryIssues(html, directory, chain)) candidates.set(entry.key, entry);
    } catch { /* Search can still discover the issue when the directory is unavailable. */ }
    for (const h of hits) {
      const link = issueLink(h.url);
      if (link?.chain === chain && !candidates.has(link.key)) candidates.set(link.key, {url:link.url});
    }
    const verified: BrochureHit[] = [];
    for (const [identity, {url: original, window: directoryWindow}] of [...candidates].sort((a,b)=>Number(!!b[1].window)-Number(!!a[1].window)).slice(0, 6)) {
      try {
        const html = await readRetailHtml(original, identity);
        const pageText = htmlToText(html).slice(0, 12_000);
        const title = htmlToText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim();
        verified.push({ url: original, pageText, title, directoryWindow });
      } catch { /* The official directory remains accessible when an edition cannot be verified. */ }
    }
    const chosen = pickBrochures(verified, chain, today);
    found.push(...chosen);
    console.log(`${chain}: ${chosen.length ? chosen.map((b) => `${b.validFrom}..${b.validTo}`).join(", ") : "nothing current found"}`);
  }
  console.log(`found ${found.length} current brochures`);
  if (dryRun) { console.log(JSON.stringify(found, null, 2)); return; }

  // 3. Add the new ones (one row per page and validity window), owned by the founder account.
  const { data: owner } = await db.from("app_admins").select("user_id").limit(1).maybeSingle();
  if (!owner) throw new Error("no admin profile to own the brochure rows");
  let added = 0;
  for (const b of found) {
    const { data: existing, error: lookupError } = await db.from("media_library").select("id,status,description").eq("kind", "brochure").eq("source_url", b.url).eq("valid_from", b.validFrom).limit(1);
    if (lookupError) throw new Error(lookupError.message);
    const description = evidenceLabel(b.validFrom, b.validTo);
    const prior = existing?.[0];
    if (prior) {
      // Upgrade only rows previously published by this importer. Preserve manual edits and archive decisions.
      if (prior.status === "published" && (prior.description === "Седмична брошура от официалния сайт на веригата. Отвори я, за да видиш всички оферти." || prior.description?.startsWith("Период, посочен от търговеца ("))) {
        const { error } = await db.from("media_library").update({ description, valid_to: b.validTo, title: b.title }).eq("id", prior.id).eq("status", "published").eq("description", prior.description);
        if (error) throw new Error(error.message);
      }
      continue;
    }
    const { error } = await db.from("media_library").insert({
      kind: "brochure", title: b.title, source_url: b.url, source_label: `${STORES[b.chain].name} (официален сайт)`,
      description,
      valid_from: b.validFrom, valid_to: b.validTo, status: "published", created_by: owner.user_id, reviewed_at: new Date().toISOString(),
    });
    if (error) console.warn(`${b.chain}: ${error.message}`); else added++;
  }
  console.log(`added ${added} new brochures`);
}

main().catch((err) => { console.error((err as Error).message); process.exit(1); });

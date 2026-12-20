// Read-only discovery. Only the authenticated /admin/media action can create media.
import { htmlToText } from "../../src/blog/sources.ts";
import { directoryIssues, readRetailHtml, pickBrochures, sofiaToday, type Brochure, type BrochureHit, type Period } from "../../src/brochures.ts";
import { CHAINS, STORES, evidenceLabel } from "../../src/brochure-sources.ts";

async function main() {
  if (!process.argv.includes("--dry-run")) throw new Error("Use --dry-run. Submit verified issues in /admin/media.");
  const found: Brochure[] = [];
  const today = sofiaToday();
  for (const chain of CHAINS) {
    const candidates = new Map<string, {url: string; window?: Period}>();
    const directory = STORES[chain].directory;
    try {
      const html = await readRetailHtml(directory);
      for (const entry of directoryIssues(html, directory, chain)) candidates.set(entry.key, entry);
    } catch { console.warn(`${chain}: directory unavailable`); }
    const verified: BrochureHit[] = [];
    for (const [identity, {url: original, window: directoryWindow}] of [...candidates].sort((a,b)=>Number(!!b[1].window)-Number(!!a[1].window)).slice(0, 6)) {
      try {
        const html = await readRetailHtml(original, identity);
        const pageText = htmlToText(html).slice(0, 12_000);
        const title = htmlToText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim();
        verified.push({ url: original, pageText, title, directoryWindow });
      } catch { console.warn(`${chain}: issue not verified`); }
    }
    const chosen = pickBrochures(verified, chain, today);
    found.push(...chosen.filter(b => b.validFrom <= today));
    console.log(`${chain}: ${chosen.length ? chosen.map((b) => `${b.validFrom}..${b.validTo}`).join(", ") : "nothing current found"}`);
  }
  // Emit the exact form fields. Keep third-party page text out of editorial copy.
  const forms = found.map(b => ({
    kind: "brochure",
    title: "Брошура на " + STORES[b.chain].name + " за " + b.validFrom + " – " + b.validTo,
    source_label: STORES[b.chain].name + " (официален сайт)",
    source_url: b.url,
    valid_from: b.validFrom,
    valid_to: b.validTo,
    description: evidenceLabel(b.validFrom, b.validTo),
  }));
  console.info(JSON.stringify({ mode: "dry-run", forms, published: 0 }));
  if (!forms.length) throw new Error("No verified current issues");
}

main().catch(() => {
  console.error("Brochure discovery incomplete. Check retailer sources and use --dry-run.");
  process.exitCode = 1;
});

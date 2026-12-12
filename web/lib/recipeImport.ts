/**
 * "Paste a link": read the recipe a public page publishes in schema.org Recipe JSON-LD (most recipe sites do) and
 * hand it back as an editable draft. Nothing from the page is executed or rendered as HTML; text is stripped of tags
 * and bounded. The user reviews the draft before it is saved, and the ingredient parser decides what the planner may use.
 */
export interface ImportedRecipe { title: string; servings: number | null; ingredients: string[]; steps: string[]; source_url: string }

// Every scan below is linear in its input: page text is attacker-controlled, and a backtracking regex over a few
// hundred KB blocks the server for minutes. Values are cut before any regex runs, and tags never span a "<".
const strip = (value: unknown, max: number): string =>
  typeof value === "string" ? value.slice(0, max * 4).replace(/<[^<>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ")
    .trim().slice(0, max) : "";

/** Bytes of a page that are searched for recipe data; recipe sites put their JSON-LD well inside this. */
export const MAX_SCANNED_CHARS = 1_000_000;
const MAX_BLOCKS = 20;
const MAX_TAG_CHARS = 1000;
const LD_JSON = /\btype\s*=\s*["']?application\/ld\+json["']?/i;

/** The bodies of <script type="application/ld+json"> blocks, found with indexOf (no regex over the page). */
function jsonLdBlocks(html: string): string[] {
  const page = html.slice(0, MAX_SCANNED_CHARS);
  // Positions found in this copy are used on the page itself, so it must keep every character in place: only ASCII
  // letters are lowered ("İ".toLowerCase() is two characters and would shift every later position).
  const lower = page.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  const blocks: string[] = [];
  let at = 0;
  while (blocks.length < MAX_BLOCKS) {
    const open = lower.indexOf("<script", at);
    if (open < 0) break;
    const tagEnd = lower.indexOf(">", open);
    if (tagEnd < 0) break;
    const close = lower.indexOf("</script", tagEnd);
    if (close < 0) break;
    const tag = page.slice(open, Math.min(tagEnd, open + MAX_TAG_CHARS));
    if (tagEnd - open <= MAX_TAG_CHARS && LD_JSON.test(tag)) blocks.push(page.slice(tagEnd + 1, close));
    at = close + 8;
  }
  return blocks;
}

function isRecipe(node: unknown): node is Record<string, unknown> {
  if (!node || typeof node !== "object") return false;
  const type = (node as Record<string, unknown>)["@type"];
  return type === "Recipe" || (Array.isArray(type) && type.includes("Recipe"));
}

function findRecipe(node: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 6 || !node || typeof node !== "object") return null;
  if (isRecipe(node)) return node;
  const values = Array.isArray(node) ? node : [(node as Record<string, unknown>)["@graph"], ...Object.values(node as object)];
  for (const v of values) { const found = findRecipe(v, depth + 1); if (found) return found; }
  return null;
}

function steps(raw: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 4 || out.length >= 40) return out;
  if (typeof raw === "string") { const s = strip(raw, 1000); if (s) out.push(s); }
  else if (Array.isArray(raw)) raw.forEach((x) => steps(x, out, depth + 1));
  else if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    if (o.itemListElement) steps(o.itemListElement, out, depth + 1); else steps(o.text ?? o.name, out, depth + 1);
  }
  return out;
}

function servings(raw: unknown): number | null {
  const text = Array.isArray(raw) ? raw.map(String).join(" ") : String(raw ?? "");
  const n = Number(/(\d+)/.exec(text)?.[1]);
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null;
}

/** The first schema.org Recipe in the page's JSON-LD blocks, or null. */
export function extractRecipe(html: string, url: string): ImportedRecipe | null {
  for (const body of jsonLdBlocks(html)) {
    let data: unknown;
    try { data = JSON.parse(body.trim()); } catch { continue; }
    const recipe = findRecipe(data);
    if (!recipe) continue;
    const title = strip(recipe.name, 240);
    const ingredients = (Array.isArray(recipe.recipeIngredient) ? recipe.recipeIngredient : [])
      .map((x) => strip(x, 300)).filter(Boolean).slice(0, 60);
    if (title.length < 2 || !ingredients.length) continue;
    return { title, servings: servings(recipe.recipeYield), ingredients, steps: steps(recipe.recipeInstructions), source_url: url };
  }
  return null;
}

/** Addresses a server must never be made to call: loopback, private, link-local, carrier-grade NAT, multicast, reserved. */
export function blockedAddress(ip: string): boolean {
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(ip);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") ||
    v6.startsWith("fea") || v6.startsWith("feb") || v6.startsWith("ff") || v6.startsWith("::ffff:") || !v6.includes(":");
}

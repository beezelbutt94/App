import { lookup } from "node:dns/promises";
import { cleanRecipeLink } from "@/lib/personalRecipes";
import { blockedAddress, extractRecipe, MAX_SCANNED_CHARS } from "@/lib/recipeImport";
import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

// Only the first MAX_SCANNED_CHARS characters are searched for recipe data; reading more is wasted bandwidth.
const MAX_BYTES = MAX_SCANNED_CHARS * 2;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });

/** Fetch a public HTTPS page, re-checking every redirect hop and the address each host resolves to. */
async function fetchPublic(start: string): Promise<{ html: string; url: string } | null> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const safe = cleanRecipeLink(url);
    if (!safe) return null;
    const host = new URL(safe).hostname;
    const addresses = await lookup(host, { all: true }).catch(() => []);
    if (!addresses.length || addresses.some((a) => blockedAddress(a.address))) return null;
    const response = await fetch(safe, { redirect: "manual", signal: AbortSignal.timeout(8000), cache: "no-store",
      headers: { "user-agent": "KoShiYamRecipeImport/1.0", accept: "text/html,application/xhtml+xml" } });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) return null;
      url = new URL(next, safe).toString();
      continue;
    }
    if (!response.ok || !/text\/html|application\/xhtml/i.test(response.headers.get("content-type") ?? "")) return null;
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (declared > MAX_BYTES) return null;
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    return { html: new TextDecoder("utf-8").decode(Buffer.concat(chunks)), url: safe };
  }
  return null;
}

/** Read the recipe from a pasted link and return it for review. Saves nothing. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Невалиден източник." }, 403);
  const { user } = await userApi();
  if (!user) return reply({ error: "Влез отново." }, 401);
  let url: string | null = null;
  try { url = cleanRecipeLink((await limitedJson(request) as { url?: unknown }).url); } catch { /* invalid body */ }
  if (!url) return reply({ error: "Въведи пълен https:// линк към публична страница." }, 400);
  try {
    const page = await fetchPublic(url);
    if (!page) return reply({ error: "Страницата не може да бъде отворена. Провери линка или въведи рецептата ръчно." }, 422);
    const recipe = extractRecipe(page.html, page.url);
    if (!recipe) return reply({ error: "На страницата няма разпознаваема рецепта. Въведи я ръчно; линкът ще се запази." }, 422);
    return reply({ recipe });
  } catch {
    return reply({ error: "Страницата не отговори навреме. Опитай отново или въведи рецептата ръчно." }, 504);
  }
}

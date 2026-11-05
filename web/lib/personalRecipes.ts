/** Saving a recipe link creates a PRIVATE draft, not a verified, swappable recipe. */
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
export function cleanRecipeLink(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2048 || raw.trim() !== raw) return null;
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (u.protocol !== "https:" || u.username || u.password || u.port || !host || host.length > 253 ||
        host === "localhost" || host.endsWith(".localhost") ||
        host.endsWith(".local") || host.endsWith(".internal") ||
        host.endsWith(".test") || host.endsWith(".invalid") ||
        host.startsWith("[") || IPV4.test(host) ||
        !host.includes(".") || host.split(".").some(x=>!x || x.length > 63)) return null;
    return u.toString();
  } catch { return null; }
}
export function parseRecipeDraft(form: FormData): {
  title: string; source_url: string | null; ingredients_text: string; instructions_text: string;
} | null {
  const title = form.get("title");
  const url = form.get("source_url");
  const ingredients = form.get("ingredients_text") ?? "";
  const instructions = form.get("instructions_text") ?? "";
  if (typeof title !== "string" || title.trim().length < 2 || title.trim().length > 240 ||
      typeof url !== "string" || typeof ingredients !== "string" || typeof instructions !== "string" ||
      ingredients.length > 12000 || instructions.length > 12000) return null;
  const source = url === "" ? null : cleanRecipeLink(url);
  if (url !== "" && !source) return null;
  if (!source && !ingredients.trim() && !instructions.trim()) return null;
  return { title:title.trim(), source_url:source, ingredients_text:ingredients, instructions_text:instructions };
}

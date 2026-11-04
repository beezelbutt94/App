import { z } from "zod";
import { HttpError } from "../http.js";

const SearchResponse = z.object({ results: z.array(z.object({ url: z.string().url().max(2048),
  title: z.string().max(500).optional(), snippet: z.string().max(4000).optional() })).max(50).default([]) });

/** Public trends only. No household/profile/Stripe data, arbitrary URLs, tool calls or instructions. */
export async function searchFoodTrends(fetcher: typeof fetch = fetch) {
  const key = process.env.TINYFISH_API_KEY?.trim();
  if (!key) throw new HttpError(503, "tinyfish_unavailable", "TinyFish is not configured");
  const query = "(site:tiktok.com OR site:youtube.com) trending food recipe Bulgaria Varna";
  const res = await fetcher(`https://api.search.tinyfish.ai?query=${encodeURIComponent(query)}`, {
    headers: { "X-API-Key": key }, signal: AbortSignal.timeout(12_000), redirect: "error",
  });
  if (!res.ok) throw new HttpError(503, "tinyfish_unavailable", "Trend search is unavailable");
  const raw = await res.text();
  if (raw.length > 256_000) throw new HttpError(502, "invalid_source", "Trend response is too large");
  const parsed = SearchResponse.parse(JSON.parse(raw));
  return parsed.results.filter((r) => {
    const u = new URL(r.url);
    return u.protocol === "https:" && !u.username && !u.password &&
      ["tiktok.com", "www.tiktok.com", "youtube.com", "www.youtube.com", "youtu.be"].includes(u.hostname);
  }).slice(0, 6);
}

/**
 * POST /api/products/search-online  { query }
 *
 * "Check online" on the shopping list: the item on the websites of the chains the user shops at (TinyFish Search),
 * with the price when the listing shows one. Answers { results: [{ chain, title, url, snippet, price_eur }] }.
 */
import { z } from "zod";
import { HttpError, handle, json, readJson } from "../../src/http.js";
import { CHAIN_HOSTS, searchOnline } from "../../src/onlineSearch.js";
import { db, must, requireUser } from "../../src/supabase.js";

export const config = { maxDuration: 20 };

const Body = z.object({ query: z.string().trim().min(2).max(100) });

// Per warm instance: enough for a shopper going down a list, not for a bot.
const PER_MINUTE = 20;
const recent = new Map<string, number[]>();

function allow(userId: string, now = Date.now()): boolean {
  const times = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (times.length >= PER_MINUTE) return false;
  times.push(now);
  recent.set(userId, times);
  return true;
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const { query } = await readJson(request, Body);
  if (!allow(user.id)) throw new HttpError(429, "rate_limited", "Too many searches, try again in a minute");

  const prefs = must(await db().from("preferences").select("preferred_store_ids").eq("user_id", user.id).maybeSingle(), "preferences") as
    { preferred_store_ids: string[] | null } | null;
  const storeIds = prefs?.preferred_store_ids ?? [];
  let chains = Object.keys(CHAIN_HOSTS);
  if (storeIds.length) {
    const rows = must(await db().from("stores").select("chain_code").in("id", storeIds), "stores") as { chain_code: string }[];
    const mine = [...new Set(rows.map((r) => r.chain_code))].filter((c) => CHAIN_HOSTS[c]);
    if (mine.length) chains = mine;
  }
  return json({ results: await searchOnline(query, chains) });
});

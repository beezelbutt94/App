import { db } from "./supabase.js";

/** Codes PostgREST / Postgres use for a table that does not exist yet (migration not applied). */
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

/**
 * The owner of the household this user joined, or null when they plan for themselves. Members see the owner's
 * menus (row level security) and do not generate their own. Before the household migration is applied every
 * user plans for themselves.
 */
export async function householdOwnerOf(userId: string): Promise<string | null> {
  const { data, error } = await db().from("household_members").select("owner_id").eq("member_id", userId).maybeSingle();
  if (error) {
    if (MISSING_TABLE.has(error.code ?? "")) return null;
    throw new Error(`household lookup: ${error.message}`);
  }
  return (data as { owner_id: string } | null)?.owner_id ?? null;
}

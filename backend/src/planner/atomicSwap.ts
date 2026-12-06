import { HttpError } from "../http.js";
import { db } from "../supabase.js";

const unavailable = () => new HttpError(503, "swap_unavailable", "Could not verify the swap. Reload the menu before retrying.");

export async function beginSwap(userId: string, menuId: string): Promise<string | null> {
  const flag = process.env.ATOMIC_SWAP_ENABLED;
  if (flag === undefined || flag === "0") return null;
  if (flag !== "1") throw unavailable();
  const { data, error } = await db().rpc("meal_swap_token_v1", { p_user: userId, p_menu: menuId });
  if (error) throw unavailable();
  if (data === null) throw new HttpError(409, "swap_conflict", "Menu or preferences unavailable.");
  if (typeof data !== "string" || !/^[a-f0-9]{64}$/.test(data)) throw unavailable();
  return data;
}

// Never retry a lost response or switch to legacy writes. The commit may have
// succeeded even if its response was lost. Refresh from the server first.
export async function commitSwap(args: {
  p_user: string; p_menu: string; p_token: string; p_add: object[]; p_drop: string[];
  p_menu_update: object; p_audit: object;
}): Promise<number> {
  const { data, error } = await db().rpc("commit_meal_swap_v1", args);
  if (error?.code === "PT409") throw new HttpError(409, "swap_conflict", "Menu, cart or preferences changed. Reload before retrying.");
  if (error?.code === "PT402") throw new HttpError(402, "subscription_required", "Menu swap limit reached.");
  if (error?.code === "PT429") throw new HttpError(429, error.message === "Menu limit reached" ? "swap_limit" : "rate_limited", "Swap limit reached.");
  if (error || typeof data !== "number" || !Number.isInteger(data) || data < 0 || data >= 20) throw unavailable();
  return data;
}

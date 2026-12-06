import { createHash } from "node:crypto";
import { HttpError } from "../http.js";
import { db } from "../supabase.js";

const unavailable = () => new HttpError(503, "swap_unavailable", "Could not verify the swap. Check the saved menu.");
const conflict = () => new HttpError(409, "swap_conflict", "Swap request or menu changed. Refresh before trying again.");

function enabled() {
  const flag = process.env.ATOMIC_SWAP_ENABLED;
  if (flag === undefined || flag === "0") return false;
  if (flag !== "1") throw unavailable();
  return true;
}

export type Receipt = { p_request: string; p_fingerprint: string };

export function swapReceipt(body: {
  request_id?: string; expected_recipe_id?: string; day: number; meal_index: number;
  reason: string; source: string; draft_id?: string;
}, retry: boolean): Receipt | undefined {
  if (!enabled()) {
    // PUT is reserved for protected retries. Never replay a legacy write.
    if (retry) throw new HttpError(409, "swap_retry_unavailable", "Reload the saved menu to check the result.");
    return;
  }
  if (!body.request_id || !body.expected_recipe_id) {
    throw new HttpError(400, "swap_client_outdated", "Reload the app before swapping.");
  }
  // User and menu are checked separately by SQL. Hash only the validated intent,
  // so prices, the date and a concurrent planner's different pick cannot alter it.
  const intent = [body.day, body.meal_index, body.expected_recipe_id, body.reason, body.source,
    body.source === "book" ? body.draft_id?.toLowerCase() : null];
  return { p_request: body.request_id, p_fingerprint: createHash("sha256").update(JSON.stringify(intent)).digest("hex") };
}

export async function swapApplied(userId: string, menuId: string, receipt: Receipt): Promise<boolean> {
  const { data, error } = await db().rpc("meal_swap_applied_v2", { p_user: userId, p_menu: menuId, ...receipt });
  if (error?.code === "PT409") throw conflict();
  if (error || typeof data !== "boolean") throw unavailable();
  return data;
}

export async function beginSwap(userId: string, menuId: string): Promise<string | null> {
  if (!enabled()) return null;
  const { data, error } = await db().rpc("meal_swap_token_v1", { p_user: userId, p_menu: menuId });
  if (error) throw unavailable();
  if (data === null) throw new HttpError(409, "swap_conflict", "Menu or preferences unavailable.");
  if (typeof data !== "string" || !/^[a-f0-9]{64}$/.test(data)) throw unavailable();
  return data;
}

export async function commitSwap(args: Receipt & {
  p_user: string; p_menu: string; p_token: string; p_add: object[]; p_drop: string[];
  p_menu_update: object; p_audit: object;
}): Promise<number> {
  const { data, error } = await db().rpc("commit_meal_swap_v2", args);
  if (error?.code === "PT409") throw conflict();
  if (error?.code === "PT402") throw new HttpError(402, "subscription_required", "Menu swap limit reached.");
  if (error?.code === "PT429") throw new HttpError(429, error.message === "Menu limit reached" ? "swap_limit" : "rate_limited", "Swap limit reached.");
  // A concurrent request already won. The handler checks the receipt again.
  if (!error && data === -1) throw conflict();
  if (error || typeof data !== "number" || !Number.isInteger(data) || data < 0 || data >= 20) throw unavailable();
  return data;
}

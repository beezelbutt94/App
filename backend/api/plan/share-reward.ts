import { HttpError, handle, json } from "../../src/http.js";
import { householdOwnerOf } from "../../src/householdAccess.js";
import { db, must, requireUser } from "../../src/supabase.js";
import { sofiaRewardMonth } from "../../src/planner/shareReward.js";

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  if (await householdOwnerOf(user.id)) {
    throw new HttpError(409, "household_member", "The household organiser generates the menu.");
  }
  const premium = must(await db().rpc("has_active_subscription", { uid: user.id }), "subscription check");
  if (premium) throw new HttpError(409, "reward_free_only", "This reward is for free accounts.");

  const month = sofiaRewardMonth();
  must(await db().from("monthly_share_claims").upsert(
    { user_id: user.id, reward_month: month },
    { onConflict: "user_id,reward_month", ignoreDuplicates: true },
  ), "claim monthly share reward");
  const usage = await db().from("menus").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("share_reward_month", month).neq("status", "failed");
  must(usage, "monthly reward usage");
  return json({ available: usage.count === 0 });
});

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/**
 * Runs one change made from the admin dashboard and lands back on it. A refused or failed change comes back as a
 * notice instead of an error page; a change that worked clears the notice an earlier failure left in the address.
 */
export async function dashboardChange(change: () => Promise<unknown>): Promise<never> {
  let failed = false;
  try { await change(); } catch { failed = true; }
  revalidatePath("/admin");
  // Outside the try: redirect leaves the action by throwing.
  redirect(failed ? "/admin?notice=error" : "/admin");
}

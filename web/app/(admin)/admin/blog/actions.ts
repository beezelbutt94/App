"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { sessionClient } from "@/lib/supabase";

const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Publish, withdraw or send back to review both language versions of one article (audited in the database). */
export async function setBlogStatus(form: FormData) {
  await requireAdmin();
  const key = String(form.get("translation_key") ?? "");
  const status = String(form.get("status") ?? "");
  const back = String(form.get("back") ?? "review");
  const tab = ["review", "published", "withdrawn"].includes(back) ? back : "review";
  if (!KEY.test(key) || key.length > 90 || !["published", "withdrawn", "review"].includes(status)) redirect(`/admin/blog?tab=${tab}&notice=invalid`);
  const db = await sessionClient();
  const { data, error } = await db.rpc("founder_set_blog_status", { p_translation_key: key, p_status: status });
  if (!error && data) updateTag("blog");
  revalidatePath("/admin/blog");
  redirect(`/admin/blog?tab=${tab}&notice=${error || !data ? "error" : status}`);
}

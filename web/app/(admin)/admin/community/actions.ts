"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { sessionClient } from "@/lib/supabase";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const TYPES = ["forum_posts", "forum_replies", "forum_reports"] as const;
export async function moderateCommunity(form: FormData) {
  await requireAdmin();
  const db = await sessionClient();
  const table = String(form.get("table") ?? "");
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!uuid.test(id) || !TYPES.includes(table as (typeof TYPES)[number]))
    redirect("/admin/community?notice=invalid");
  const allowed = table === "forum_reports" ? ["reviewed","dismissed"] : ["published","hidden"];
  if (!allowed.includes(status)) redirect("/admin/community?notice=invalid");
  const target = table as (typeof TYPES)[number];
  const { error } = await db.from(target).update({ status, reviewed_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/community");
  revalidatePath("/forum");
  redirect("/admin/community?notice=" + (error ? "error" : "saved"));
}

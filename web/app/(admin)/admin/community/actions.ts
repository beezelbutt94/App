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
  const { data, error } = await db.from(target).update({ status, reviewed_at: new Date().toISOString() })
    .eq("id", id).select("id").maybeSingle();
  revalidatePath("/admin/community");
  revalidatePath("/forum");
  redirect("/admin/community?notice=" + (error || !data ? "error" : "saved"));
}

/**
 * Hide a reported published object without granting write access to reporters.
 * The moderator makes the decision; the underlying RLS requires am_i_admin().
 */
export async function hideReportedContent(form: FormData) {
  await requireAdmin();
  const reportId = String(form.get("report_id") ?? "");
  if (!uuid.test(reportId)) redirect("/admin/community?notice=invalid");
  const db = await sessionClient();
  const {data:report,error:readError} = await db.from("forum_reports")
    .select("id,post_id,reply_id,status").eq("id",reportId).eq("status","open").maybeSingle();
  if (readError || !report) redirect("/admin/community?notice=error");
  const target = report.reply_id ? "forum_replies" : "forum_posts";
  const targetId = report.reply_id ?? report.post_id;
  if (!targetId || !uuid.test(targetId)) redirect("/admin/community?notice=invalid");

  // Fail closed: a report remains open if the content update fails.
  const {data:updated,error:hideError} = await db.from(target)
    .update({status:"hidden",reviewed_at:new Date().toISOString()})
    .eq("id",targetId).select("id").maybeSingle();
  if (hideError || !updated) redirect("/admin/community?notice=error");
  const {data:closed,error:closeError} = await db.from("forum_reports")
    .update({status:"reviewed",reviewed_at:new Date().toISOString()})
    .eq("id",reportId).eq("status","open").select("id").maybeSingle();
  revalidatePath("/admin/community");
  revalidatePath("/forum");
  redirect("/admin/community?notice="+(closeError||!closed?"partial":"saved"));
}

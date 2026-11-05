"use server";
import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const clean = (v: FormDataEntryValue | null, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max + 1) : "";

async function viewer() {
  const db = await sessionClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (!user || error) redirect("/app/login");
  return { db, user };
}
export async function createForumPost(form: FormData) {
  const { db, user } = await viewer();
  const title = clean(form.get("title"), 160);
  const body = clean(form.get("body"), 10000);
  if (title.length < 5 || title.length > 160 || body.length < 10 || body.length > 10000)
    redirect("/forum?notice=invalid");
  const { error } = await db.from("forum_posts").insert({ author_id: user.id, title, body });
  redirect(error ? "/forum?notice=error" : "/forum?notice=pending");
}
export async function createForumReply(form: FormData) {
  const { db, user } = await viewer();
  const postId = clean(form.get("post_id"), 36);
  const body = clean(form.get("body"), 5000);
  if (!uuid.test(postId)) redirect("/forum");
  if (body.length < 2 || body.length > 5000) redirect(`/forum/${postId}?notice=invalid`);
  const { error } = await db.from("forum_replies").insert({ author_id: user.id, post_id: postId, body });
  redirect(`/forum/${postId}?notice=${error ? "error" : "pending"}`);
}
export async function reportForumContent(form: FormData) {
  const { db, user } = await viewer();
  const postId = clean(form.get("post_id"), 36);
  const replyId = clean(form.get("reply_id"), 36);
  const reason = clean(form.get("reason"), 2000);
  if (!uuid.test(postId) || (replyId && !uuid.test(replyId)))
    redirect("/forum");
  if (reason.length < 10 || reason.length > 2000) redirect(`/forum/${postId}?notice=invalid`);
  const payload = { reporter_id: user.id, reason,
    post_id: replyId ? null : postId, reply_id: replyId || null };
  const { error } = await db.from("forum_reports").insert(payload);
  redirect(`/forum/${postId}?notice=${error ? "error" : "reported"}`);
}

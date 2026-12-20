"use server";

import { revalidatePath, updateTag } from "next/cache";
import { isoDate } from "@/lib/founderAdmin";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { sessionClient } from "@/lib/supabase";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const value = (f: FormData, k: string, max = 3000) => String(f.get(k) ?? "").trim().slice(0,max+1);

export async function submitEditorialAsset(form: FormData) {
  await requireAdmin();
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/admin/login");
  const kind = value(form,"kind",20);
  const title = value(form,"title",180);
  const description = value(form,"description",3000);
  const source_label = value(form,"source_label",150);
  const source_url = value(form,"source_url",2048);
  const valid_from = value(form,"valid_from",10) || null;
  const valid_to = value(form,"valid_to",10) || null;
  let allowed = false;
  try {
    const parsed = new URL(source_url);
    allowed = parsed.protocol === "https:" && !parsed.username && !parsed.password &&
      parsed.hostname.length > 3 && parsed.port === "";
  } catch { redirect("/admin/media?notice=invalid"); }
  if (!["video","brochure"].includes(kind) || title.length<5 || title.length>180 ||
      source_label.length<2 || source_label.length>150 || description.length>3000 ||
      !allowed || source_url.length>2048 ||
      (valid_from && !isoDate(valid_from)) || (valid_to && !isoDate(valid_to)) ||
      (kind==="brochure" && (!valid_from || !valid_to || valid_to<valid_from)) ||
      (valid_to && (!valid_from || valid_to<valid_from)))
    redirect("/admin/media?notice=invalid");
  const { error } = await db.from("media_library").insert({
    kind,title,description,source_label,source_url,valid_from,valid_to,
    status:"draft",created_by:user.id,
  });
  revalidatePath("/admin/media");
  redirect("/admin/media?notice="+(error ? "error":"draft"));
}
export async function moderateEditorialAsset(form: FormData) {
  await requireAdmin();
  const id = value(form,"id",36), status=value(form,"status",16);
  if (!uuid.test(id) || !["published","archived","draft"].includes(status))
    redirect("/admin/media?notice=invalid");
  const db=await sessionClient();
  const { data, error } = await db.from("media_library")
    .update({ status, reviewed_at:new Date().toISOString() }).eq("id",id).select("id").maybeSingle();
  if (error || !data) redirect("/admin/media?notice=error");
  updateTag("brochures");
  revalidatePath("/admin/media");
  revalidatePath("/media");
  redirect("/admin/media?notice=saved");
}

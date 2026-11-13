import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Проверка на служебния достъп" };

/** Single post-login destination; never trusts a client-supplied redirect URL. */
export default function StaffEntry() {
  if (process.env.STAFF_RBAC_ENABLED === "1") redirect("/admin/staff");
  redirect("/admin");
}

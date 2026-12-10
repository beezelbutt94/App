import { familyPackPreview, familyPackEnabled } from "@/lib/familyPack";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { founderAction, loadPeople, uuid } from "@/lib/founderAdmin";

export const dynamic = "force-dynamic";
export const metadata = { title: "People" };

async function act(form: FormData) {
  "use server";
  await requireAdmin();
  const userId = uuid(form.get("user_id"));
  const action = String(form.get("action") ?? "");
  const back = String(form.get("back") ?? "/admin/people").startsWith("/admin/people") ? String(form.get("back")) : "/admin/people";
  if (!userId) redirect(`${back}${back.includes("?") ? "&" : "?"}notice=invalid`);
  const role = form.get("role");
  if ((action === "grant" || action === "revoke") && role !== "tester" && role !== "moderator" && role !== "family_pack") {
    redirect("/admin/people?notice=invalid");
  }
  if (role === "family_pack" && !(action === "revoke" ? familyPackPreview() : familyPackEnabled())) {
    redirect("/admin/people?notice=invalid");
  }
  const days = Number(form.get("days"));
  const body = action === "block" ? { action: "block_user", user_id: userId, reason: String(form.get("reason") ?? "").slice(0, 300) || null }
    : action === "unblock" ? { action: "unblock_user", user_id: userId }
    : action === "grant" ? { action: "grant_role", user_id: userId, role, days: Number.isInteger(days) && days > 0 ? days : null }
    : action === "revoke" ? { action: "revoke_role", user_id: userId, role } : null;
  let notice = "saved";
  if (!body) notice = "invalid";
  else try { await founderAction(body); } catch { notice = "error"; }
  revalidatePath("/admin/people");
  redirect(`${back}${back.includes("?") ? "&" : "?"}notice=${notice}`);
}

const NOTICES: Record<string, string> = { saved: "Saved.", invalid: "Invalid request.", error: "The change was refused. An administrator or the founder cannot be blocked." };
const date = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

export default async function People({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; notice?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const q = (query.q ?? "").slice(0, 80);
  const page = Math.max(0, Number.parseInt(query.page ?? "0", 10) || 0);
  const data = await loadPeople(q, page);
  const back = `/admin/people?q=${encodeURIComponent(q)}&page=${page}`;
  const pilot = familyPackEnabled();
  const preview = familyPackPreview();
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));
  return <div className="wrap admin">
    <div className="bar"><h1>People</h1><a href="/admin">← Dashboard</a>{pilot && <a href="/admin/family-pack">Семеен пакет</a>}</div>
    {query.notice && NOTICES[query.notice] && <p role={query.notice === "saved" ? "status" : "alert"} className={query.notice === "saved" ? "" : "alert"}>{NOTICES[query.notice]}</p>}
    <form method="get" className="form" role="search"><label htmlFor="q">Search by e-mail</label><input id="q" name="q" defaultValue={q} maxLength={80} /><button type="submit">Search</button></form>
    <p className="note">{data.total} accounts · page {page + 1} of {pages}. Testers get Premium without paying; moderators review the forum. Neither can open this dashboard.</p>
    <div className="table-wrap"><table className="data">
      <thead><tr><th>Account</th><th>Joined</th><th>Plan</th><th>Roles</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{data.users.map((u) => {
        const active = u.roles.filter((r) => r.active);
        return <tr key={u.id}>
          <td>{u.email ?? <span className="note">{u.id}</span>}{u.display_name && <div className="note">{u.display_name}</div>}</td>
          <td>{date(u.created_at)}</td>
          <td>{u.subscription ? `${u.subscription.plan} · ${u.subscription.status}` : u.free_plans_used ? "free plan used" : "—"}</td>
          <td>{u.is_founder ? "founder" : u.is_admin ? "admin" : active.map((r) => `${r.role}${r.expires_at ? ` until ${date(r.expires_at)}` : ""}`).join(", ") || "—"}</td>
          <td className={u.blocked ? "bad" : ""}>{u.blocked ? `blocked ${date(u.blocked.blocked_at)}${u.blocked.reason ? `: ${u.blocked.reason}` : ""}` : "active"}</td>
          <td>{u.is_founder || u.is_admin ? <span className="note">protected</span> : <div className="admin-actions">
            {(["tester", "moderator", "family_pack"] as const)
              .filter(role => role !== "family_pack" || pilot || (preview && active.some(r => r.role === role)))
              .map((role) => active.some((r) => r.role === role)
              ? <form action={act} key={role}><input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="action" value="revoke" /><input type="hidden" name="role" value={role} /><input type="hidden" name="back" value={back} /><button className="link" type="submit">Remove {role}</button></form>
              : <form action={act} key={role}><input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="action" value="grant" /><input type="hidden" name="role" value={role} /><input type="hidden" name="back" value={back} />
                  {(role === "tester" || role === "family_pack") && <label className="note">days <input name="days" type="number" min={1} max={role === "family_pack" ? 7 : 3650}
                    required={role === "family_pack"} defaultValue={role === "family_pack" ? 1 : undefined} placeholder="∞" style={{ width: 64 }} /></label>}
                  <button className="link" type="submit">Make {role}</button></form>)}
            {u.blocked
              ? <form action={act}><input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="action" value="unblock" /><input type="hidden" name="back" value={back} /><button className="link" type="submit">Unblock</button></form>
              : <form action={act}><input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="action" value="block" /><input type="hidden" name="back" value={back} />
                  <input name="reason" maxLength={300} placeholder="reason" aria-label={`Reason for blocking ${u.email ?? u.id}`} /><button className="link bad" type="submit">Block</button></form>}
          </div>}</td>
        </tr>;
      })}</tbody>
    </table></div>
    <nav className="admin-actions" aria-label="Pages">
      {page > 0 && <a href={`/admin/people?q=${encodeURIComponent(q)}&page=${page - 1}`}>← Previous</a>}
      {page + 1 < pages && <a href={`/admin/people?q=${encodeURIComponent(q)}&page=${page + 1}`}>Next →</a>}
    </nav>
  </div>;
}

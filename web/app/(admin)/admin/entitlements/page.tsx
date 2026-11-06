import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/staff";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Подарен Premium достъп · KoShiYam" };
type Grant = { user_id: string; email: string; valid_until: string; revoked_at: string | null; note: string };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function statusOf(row: Grant): string {
  if (row.revoked_at) return "Отнет";
  return Date.parse(row.valid_until) > Date.now() ? "Активен" : "Изтекъл";
}
async function give(form: FormData) {
  "use server";
  await requireOwner("billing.grant");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const days = Number(form.get("days"));
  const note = String(form.get("note") ?? "").trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !Number.isInteger(days) || days < 1 || days > 365 || note.length < 10 || note.length > 500) {
    redirect("/admin/entitlements?status=invalid");
  }
  const client = await sessionClient();
  const { error } = await client.rpc("owner_grant_complimentary_access", {
    p_email: email, p_days: days, p_note: note,
  });
  if (error) redirect("/admin/entitlements?status=failed");
  revalidatePath("/admin/entitlements");
  redirect("/admin/entitlements?status=granted");
}
async function revoke(form: FormData) {
  "use server";
  await requireOwner("billing.grant");
  const user_id = String(form.get("user_id") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!uuid.test(user_id) || note.length < 10 || note.length > 500)
    redirect("/admin/entitlements?status=invalid");
  const client = await sessionClient();
  const { data, error } = await client.rpc("owner_revoke_complimentary_access", {
    p_user: user_id, p_note: note,
  });
  if (error || data !== true) redirect("/admin/entitlements?status=failed");
  revalidatePath("/admin/entitlements");
  redirect("/admin/entitlements?status=revoked");
}
const messages: Record<string,string> = {
  granted: "Premium достъпът е записан. Не е създаден Stripe абонамент.",
  revoked: "Безплатният Premium достъп е отнет.",
  invalid: "Проверете имейла, срока (1–365 дни) и основанието (10–500 символа).",
  failed: "Операцията не е записана. Проверете потвърждението на профила, MFA и връзката с базата.",
};
export default async function OwnerEntitlements({searchParams}: {searchParams: Promise<{status?:string}>}) {
  await requireOwner("billing.grant");
  const client = await sessionClient();
  const {data,error} = await client.rpc("owner_list_complimentary_access");
  const rows: Grant[] = !error && Array.isArray(data) ? data as Grant[] : [];
  const {status} = await searchParams;
  return <main className="wrap admin" style={{paddingTop:36,paddingBottom:80}}>
    <header className="bar"><h1>Подарени абонаменти</h1><a href="/admin/staff">Служебен портал</a></header>
    <p className="note">Само собственик с MFA може да даде или отнеме безплатен Premium достъп. Плащанията и Stripe абонаментите остават непокътнати.</p>
    {status && messages[status] && <p role={status==="granted"||status==="revoked"?"status":"alert"}>{messages[status]}</p>}
    <section className="card" style={{maxWidth:640,padding:24}}>
      <h2>Предостави Premium</h2>
      <form action={give} className="form">
        <label htmlFor="complimentary-email">Потвърден потребителски имейл</label>
        <input id="complimentary-email" type="email" name="email" maxLength={254} required autoComplete="off"/>
        <label htmlFor="complimentary-days">Срок</label>
        <select id="complimentary-days" name="days" defaultValue="30">
          <option value="7">7 дни</option><option value="30">30 дни</option>
          <option value="90">90 дни</option><option value="365">365 дни</option>
        </select>
        <label htmlFor="complimentary-note">Основание за предоставяне (вътрешен журнал)</label>
        <textarea id="complimentary-note" name="note" required minLength={10} maxLength={500}
          placeholder="Например: компенсация за проблем с услуга"/>
        <button type="submit">Предостави достъп</button>
      </form>
    </section>
    <h2 style={{marginTop:32}}>Последни назначения</h2>
    {error && <p role="alert">Регистърът не е достъпен. Управлението е блокирано.</p>}
    <div className="table-wrap"><table className="data">
      <thead><tr><th>Профил</th><th>Изтича</th><th>Статус</th><th>Основание</th><th>Отмяна</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.user_id}>
        <td>{row.email}</td><td>{row.valid_until.slice(0,16).replace("T"," ")}</td>
        <td>{statusOf(row)}</td><td>{row.note}</td>
        <td>{statusOf(row)==="Активен" && <form action={revoke} className="form">
          <input type="hidden" name="user_id" value={row.user_id}/>
          <label htmlFor={`revoke-${row.user_id}`}>Основание за отнемане</label>
          <input id={`revoke-${row.user_id}`} name="note" minLength={10} maxLength={500} required/>
          <button type="submit" className="secondary">Отнеми</button>
        </form>}</td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && !error && <p className="note">Няма ръчно предоставени абонаменти.</p>}
  </main>;
}

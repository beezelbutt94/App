import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";
import { requireOwner } from "@/lib/staff";

export const dynamic = "force-dynamic";
export const metadata = { title: "Роли и достъп · KoShiYam" };

const allowedRoles = ["administrator", "moderator", "support", "analyst"] as const;
const delegated = [
  ["dashboard.read", "Преглед на контролния панел"],
  ["users.read", "Преглед на потребители"],
  ["catalog.review", "Проверка на каталози"],
  ["recipes.review", "Проверка на рецепти"],
  ["community.moderate", "Модерация на общността"],
  ["tickets.manage", "Разрешаване на сигнали"],
  ["prices.read", "Отчети за цени"],
  ["scrapers.read", "Преглед на scraper-и"],
  ["scrapers.manage", "Управление на scraper-и"],
  ["billing.read", "Преглед на абонаменти"],
] as const;

type StaffRow = {
  user_id: string; email: string; staff_marker: string; role: string;
  permissions: string[]; active: boolean; granted_at: string;
};
async function changeStaff(form: FormData) {
  "use server";
  await requireOwner("staff.manage");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role") ?? "");
  const permissions = form.getAll("permissions").map(String);
  const active = form.get("operation") !== "revoke";
  if (!email.includes("@") || email.length > 254 ||
      !allowedRoles.includes(role as typeof allowedRoles[number]) ||
      permissions.length > delegated.length ||
      permissions.some(cap => !delegated.some(([id]) => id === cap))) {
    redirect("/admin/team?status=invalid");
  }
  const client = await sessionClient();
  const { error } = await client.rpc("owner_manage_staff_email", {
    p_email: email, p_role: role, p_permissions: permissions, p_active: active,
  });
  if (error) redirect("/admin/team?status=failed");
  revalidatePath("/admin/team");
  redirect("/admin/team?status=saved");
}
const notices: Record<string,string> = {
  saved: "Промяната е записана в журнала.",
  invalid: "Невалидни данни или роля.",
  failed: "Неуспешна операция. Проверете дали профилът е потвърден и разрешенията са подходящи.",
};
export default async function StaffTeamPage({searchParams}: {
  searchParams: Promise<{status?:string}>;
}) {
  const owner = await requireOwner("staff.manage");
  const client = await sessionClient();
  const {data, error} = await client.rpc("owner_list_staff");
  const rows: StaffRow[] = !error && Array.isArray(data) ? data as StaffRow[] : [];
  const {status} = await searchParams;
  return <main className="wrap admin" style={{paddingTop:32,paddingBottom:80}}>
    <div className="bar"><h1>Екип и разрешения</h1><a href="/admin">Назад към dashboard</a></div>
    <p className="note">Този екран е достъпен само за потвърден собственик след MFA. Маркерите са за отчетност, не за вход.</p>
    <p>Вашият маркер: <strong className="mono">{owner.marker}</strong></p>
    {status && notices[status] && <p role={status==="saved"?"status":"alert"}>{notices[status]}</p>}
    {error && <p role="alert">Директорията с роли не е достъпна. Промените са блокирани.</p>}
    <section className="card" style={{padding:24,maxWidth:800}}>
      <h2>Назначи или промени роля</h2>
      <p className="note">Профилът трябва вече да съществува и имейлът му да е потвърден. Не можете да назначите втори собственик.</p>
      <form action={changeStaff} className="form">
        <label htmlFor="staff-email">Потребителски имейл</label>
        <input id="staff-email" type="email" name="email" autoComplete="off" required maxLength={254}/>
        <label htmlFor="staff-role">Роля</label>
        <select id="staff-role" name="role" defaultValue="moderator">
          {allowedRoles.map(role => <option key={role} value={role}>{role}</option>)}
        </select>
        <fieldset><legend>Изрично позволени действия</legend>
          <div style={{display:"grid",gap:9,paddingTop:12}}>
            {delegated.map(([cap,label]) => <label key={cap} style={{display:"flex",gap:8,alignItems:"center"}}>
              <input type="checkbox" name="permissions" value={cap}/> {label}
            </label>)}
          </div>
        </fieldset>
        <p className="note">Сървърът проверява дали комбинацията от роля и права е разрешена. Права за назначаване на персонал, подаръчни абонаменти и аварийно спиране не могат да бъдат делегирани.</p>
        <button type="submit">Запиши ролята</button>
      </form>
    </section>
    <h2>Одобрени профили</h2>
    {rows.length === 0 ? <p>Няма достъпни записи за екипа.</p> : <div className="table-wrap">
      <table className="data"><thead><tr><th>Профил</th><th>Маркер</th><th>Роля</th><th>Права</th><th>Състояние</th><th>Действие</th></tr></thead>
      <tbody>{rows.map(s => <tr key={s.user_id}>
        <td>{s.email}</td><td className="mono">{s.staff_marker}</td><td>{s.role}</td>
        <td>{(s.permissions??[]).join(", ")||"—"}</td><td>{s.active?"Активен":"Отнет"}</td>
        <td>{s.role!=="owner" && s.active && <form action={changeStaff}>
          <input type="hidden" name="email" value={s.email}/>
          <input type="hidden" name="role" value={s.role}/>
          {(s.permissions??[]).map(x => <input key={x} type="hidden" name="permissions" value={x}/>)}
          <input type="hidden" name="operation" value="revoke"/>
          <button type="submit" className="secondary" aria-label={"Отнеми достъпа на "+s.email}>Отнеми достъп</button>
        </form>}</td>
      </tr>)}</tbody></table>
    </div>}
    <p className="note">За промяна на роля използвайте формуляра отгоре. Отнетите маркери никога не дават достъп.</p>
  </main>;
}

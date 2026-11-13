import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/staff";
import { sessionClient } from "@/lib/supabase";
import { parsePremiumCommand, type PremiumCommand } from "@/lib/premiumGrant";

export const dynamic = "force-dynamic";
export const metadata = { title: "Подарен Premium · KoShiYam" };

type GrantRow = {
  email: string;
  expires_at: string;
  revoked_at: string | null;
  reason: string;
  granted_at: string;
};
const date = (value: string) => new Intl.DateTimeFormat("bg-BG", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit",
  minute: "2-digit", timeZone: "Europe/Sofia",
}).format(new Date(value));

async function changePremium(form: FormData) {
  "use server";
  await requireOwner("billing.grant");
  let cmd: PremiumCommand;
  try {
    cmd = parsePremiumCommand({
      operation: form.get("operation"),
      email: form.get("email"),
      days: form.get("days"),
      reason: form.get("reason"),
    });
  } catch {
    redirect("/admin/premium?notice=invalid");
  }
  const supabase = await sessionClient();
  const { error } = await supabase.rpc("owner_manage_premium", {
    p_email: cmd.email, p_operation: cmd.operation,
    p_days: cmd.days, p_reason: cmd.reason,
  });
  if (error) redirect("/admin/premium?notice=failed");
  revalidatePath("/admin/premium");
  redirect("/admin/premium?notice=saved");
}

export default async function PremiumOwnerPage({ searchParams }: {
  searchParams: Promise<{notice?:string}>;
}) {
  const owner = await requireOwner("billing.grant");
  const db = await sessionClient();
  const { data, error } = await db.rpc("owner_list_premium");
  const { notice } = await searchParams;
  const rows = Array.isArray(data) ? data as GrantRow[] : [];
  return <main className="wrap admin" style={{ paddingTop: 36, paddingBottom: 80 }}>
    <div className="bar"><h1>Premium достъп · собственик</h1>
      <a href="/admin">Контролен панел</a>
    </div>
    <p className="note">Профил: {owner.email} · Маркер: {owner.marker}</p>
    <p>Предоставяйте Premium функции за ограничен срок без плащане.
      Тази операция не създава Stripe абонамент, не генерира фактура и не променя реалните плащания.</p>
    {notice === "saved" && <p role="status">Промяната е записана и одитирана.</p>}
    {notice === "invalid" && <p role="alert">Проверете имейла, срока и причината.</p>}
    {notice === "failed" && <p role="alert">Достъпът не е променен. Проверете потвърдения профил и разрешенията.</p>}
    {error ? <p role="alert">
      Функцията не е налична в базата. Формулярът остава заключен до проверена миграция.
    </p> : <>
      <section className="card" style={{ padding: 24, maxWidth: 760 }}>
        <h2>Предоставяне или отнемане на Premium</h2>
        <form action={changePremium} className="form">
          <label htmlFor="premium-email">Имейл на регистрирания потребител</label>
          <input id="premium-email" name="email" type="email" maxLength={254} required autoComplete="off"/>
          <label htmlFor="premium-action">Действие</label>
          <select id="premium-action" name="operation" defaultValue="grant">
            <option value="grant">Предостави Premium</option>
            <option value="revoke">Отнеми ръчно предоставения Premium</option>
          </select>
          <label htmlFor="premium-days">Срок в дни (1–365; само при предоставяне)</label>
          <input id="premium-days" name="days" type="number" defaultValue={30}
            min={1} max={365} step={1}/>
          <label htmlFor="premium-reason">Основание (10–240 знака)</label>
          <textarea id="premium-reason" name="reason" required
            minLength={10} maxLength={240} rows={3}
            placeholder="Например: компенсация за потвърден проблем със синхронизацията" />
          <p className="note">Само основателят с активна двуфакторна сесия може да извършва тези операции.
            Отнемането не отменя платен Stripe абонамент.</p>
          <button type="submit">Запиши промяната</button>
        </form>
      </section>
      <h2>Ръчно предоставен Premium</h2>
      <div className="table-wrap">
        <table className="data"><thead><tr><th>Потребител</th><th>Статус</th>
          <th>Валидност</th><th>Причина</th><th>Предоставен на</th></tr></thead>
          <tbody>{rows.map(g => {
            const status = g.revoked_at ? "Отнет" :
              Date.parse(g.expires_at) > Date.now() ? "Активен" : "Изтекъл";
            return <tr key={g.email}>
              <td>{g.email}</td><td>{status}</td>
              <td>{date(g.expires_at)}</td><td>{g.reason}</td><td>{date(g.granted_at)}</td>
            </tr>;
          })}</tbody>
        </table>
        {!rows.length && <p className="note">Няма регистрирани ръчни Premium разрешения.</p>}
      </div>
    </>}
  </main>;
}

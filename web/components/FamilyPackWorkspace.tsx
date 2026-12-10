import { familyPackEnabled } from "@/lib/familyPack";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";

async function operatorClient() {
  if (!familyPackEnabled()) notFound();
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user?.email_confirmed_at) notFound();
  const access = await db.rpc("can_operate_family_pack");
  if (access.error || access.data !== true) notFound();
  return db;
}

async function withdraw(form: FormData) {
  "use server";
  const db = await operatorClient();
  const target = form.get("target");
  if (typeof target !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(target)) notFound();
  const { data, error } = await db.rpc("family_pack_mark_withdrawn", { target });
  if (error?.code === "42501") notFound();
  const path = form.get("workspace") === "operator" ? "/app/family-pack-operator" : "/admin/family-pack";
  revalidatePath(path);
  redirect(path + "?result=" + (error ? "error" : data ? "saved" : "unchanged"));
}

export async function FamilyPackWorkspace({ searchParams, delegated = false }: { searchParams: Promise<{ result?: string }>; delegated?: boolean }) {
  const db = await operatorClient();
  const { result } = await searchParams;
  const { data, error } = await db.rpc("family_pack_operator_requests");
  if (error?.code === "42501") notFound();
  const rows = (data ?? []) as { user_id: string; created_at: string; withdrawn_at: string | null }[];
  return <main className="wrap admin" lang="bg">
    <h1>Тест на семейния пакет · Заявки</h1>
    {result === "saved" && <p role="status">Оттеглянето е записано.</p>}
    {result === "unchanged" && <p role="status">Няма активна заявка за тази операция.</p>}
    {(error || result === "error") && <p role="alert">Операцията не е завършена. Опитай отново.</p>}
    <p>Последни 100 заявки. Отбелязвай оттегляне след потвърдено искане от потребителя.</p>
    <div className="table-wrap"><table className="data">
      <thead><tr><th>Профил</th><th>Получена (UTC)</th><th>Статус</th><th>Действие</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.user_id}>
        <td>{row.user_id}</td><td><time dateTime={row.created_at}>{row.created_at.slice(0, 10)}</time></td>
        <td>{row.withdrawn_at ? "Оттеглена" : "Активна"}</td>
        <td>{!row.withdrawn_at && <form action={withdraw}>
          <input type="hidden" name="workspace" value={delegated ? "operator" : "founder"} />
          <input type="hidden" name="target" value={row.user_id} />
          <button type="submit">Отбележи оттегляне</button>
        </form>}</td>
      </tr>)}</tbody>
    </table></div>
  </main>;
}

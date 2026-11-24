import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { operatorRegistry } from "@/lib/operatorRegistry";

export const dynamic = "force-dynamic";
export const metadata = { title: "Оператори и достъп" };

export default async function OperatorsPage() {
  await requireAdmin();
  return (
    <main className="wrap admin" lang="bg">
      <div className="bar">
        <h1>Оператори и достъп</h1>
        <Link href="/admin/people">Към потребителите</Link>
      </div>
      <p>Каталог за планиране на делегиран достъп. Тази страница показва предвидените права и предавания между операторите.</p>
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>Позиция</th><th>Достъп</th><th>Операции</th><th>Следващ отговорник</th></tr></thead>
          <tbody>
            {operatorRegistry.map((role) => (
              <tr key={role.id}>
                <th scope="row">{role.title}</th>
                <td>{role.read}</td>
                <td><ul>{role.actions.map((action) => <li key={action}><code>{action}</code></li>)}</ul></td>
                <td>{role.handoff}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

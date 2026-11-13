import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { founderAction, isoDate, loadFinance, money, type Summary } from "@/lib/founderAdmin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Finance" };

const num = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? "").replace(",", ".")); return String(v ?? "").trim() === "" || !Number.isFinite(n) ? null : n; };

async function act(form: FormData) {
  "use server";
  await requireAdmin();
  const action = String(form.get("action") ?? "");
  const back = `/admin/finance?from=${isoDate(form.get("from")) ?? ""}&to=${isoDate(form.get("to")) ?? ""}`;
  let body: Record<string, unknown> | null = null;
  if (action === "add") body = { action: "add_finance_entry", kind: String(form.get("kind")), category: String(form.get("category") ?? "").trim(),
    vendor: String(form.get("vendor") ?? "").trim(), amount: num(form.get("amount")), currency: form.get("currency") === "USD" ? "USD" : "EUR",
    usd_to_eur: num(form.get("usd_to_eur")), occurred_on: isoDate(form.get("occurred_on")), note: String(form.get("note") ?? "").trim() || null };
  if (action === "delete") body = { action: "delete_finance_entry", id: Number(form.get("id")) };
  if (action === "settings") body = { action: "set_finance_settings", vat_rate_pct: num(form.get("vat_rate_pct")),
    income_tax_rate_pct: num(form.get("income_tax_rate_pct")), usd_to_eur: num(form.get("usd_to_eur")) };
  let notice = "saved";
  if (!body) notice = "invalid";
  else try { await founderAction(body); } catch { notice = "error"; }
  revalidatePath("/admin/finance");
  redirect(`${back}&notice=${notice}`);
}

function Totals({ title, s }: { title: string; s: Summary }) {
  return <div className="card"><h3>{title}</h3><table className="data"><tbody>
    <tr><th>Income (customers paid)</th><td className="r">{money(s.income_cents)}</td></tr>
    <tr><th>Refunds</th><td className="r">−{money(s.refunds_cents)}</td></tr>
    <tr><th>VAT in income</th><td className="r">{s.vat_cents === null ? money(null) : `−${money(s.vat_cents)}`}</td></tr>
    <tr><th>Income after tax</th><td className="r">{money(s.income_after_tax_cents)}</td></tr>
    <tr><th>Expenses</th><td className="r">−{money(s.expenses_cents)}</td></tr>
    <tr><th>Income after expenses (before income tax)</th><td className={`r ${s.profit_before_tax_cents < 0 ? "bad" : "ok"}`}>{money(s.profit_before_tax_cents)}</td></tr>
    <tr><th>Income tax</th><td className="r">{s.income_tax_cents === null ? money(null) : `−${money(s.income_tax_cents)}`}</td></tr>
    <tr><th>Net result</th><td className="r"><strong>{money(s.net_profit_cents)}</strong></td></tr>
  </tbody></table></div>;
}

export default async function Finance({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; notice?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const data = await loadFinance(isoDate(query.from) ?? `${today.slice(0, 7)}-01`, isoDate(query.to) ?? today);
  const hidden = <><input type="hidden" name="from" value={data.from} /><input type="hidden" name="to" value={data.to} /></>;
  return <div className="wrap admin">
    <div className="bar"><h1>Finance</h1><a href="/admin">← Dashboard</a></div>
    {query.notice === "saved" && <p role="status">Saved.</p>}
    {(query.notice === "error" || query.notice === "invalid") && <p role="alert" className="alert">Not saved. Check the amount (max two decimals), the date, and that a USD entry has its rate.</p>}
    <p className="note">KoShiYam only: do not enter shared personal costs (GitHub Pro, StudioForge on Railway) unless you decide a share belongs here. Amounts are what was actually paid, not usage warnings.</p>
    <form method="get" className="admin-actions"><label>From <input type="date" name="from" defaultValue={data.from} /></label><label>To <input type="date" name="to" defaultValue={data.to} /></label><button type="submit">Show</button></form>
    <div className="kpis"><Totals title={`${data.from} – ${data.to}`} s={data.period} /><Totals title="Year to date" s={data.year_to_date} /><Totals title="All time" s={data.all_time} /></div>

    <h2>Expenses by category and vendor ({data.from} – {data.to})</h2>
    <div className="kpis">
      <div className="card"><table className="data"><tbody>{data.period.expenses_by_category.map((c) => <tr key={c.name}><th>{c.name}</th><td className="r">{money(c.cents)}</td></tr>)}</tbody></table></div>
      <div className="card"><table className="data"><tbody>{data.period.expenses_by_vendor.map((c) => <tr key={c.name}><th>{c.name}</th><td className="r">{money(c.cents)}</td></tr>)}</tbody></table></div>
    </div>

    <h2>Add an entry</h2>
    <form action={act} className="form admin-form">{hidden}<input type="hidden" name="action" value="add" />
      <label>Type<select name="kind"><option value="expense">Expense</option><option value="income">Income</option><option value="refund">Refund</option></select></label>
      <label>Category<input name="category" required maxLength={40} list="categories" placeholder="hosting" /></label>
      <datalist id="categories">{["hosting", "database", "data", "ai", "tools", "design", "domains", "payment_fees", "legal", "marketing", "subscriptions"].map((c) => <option key={c} value={c} />)}</datalist>
      <label>Vendor<input name="vendor" required maxLength={80} placeholder="Vercel" /></label>
      <label>Amount<input name="amount" required inputMode="decimal" placeholder="24.00" /></label>
      <label>Currency<select name="currency"><option>EUR</option><option>USD</option></select></label>
      <label>USD → EUR rate (USD only)<input name="usd_to_eur" inputMode="decimal" defaultValue={data.settings.usd_to_eur ?? ""} /></label>
      <label>Date<input type="date" name="occurred_on" required defaultValue={today} /></label>
      <label>Note<input name="note" maxLength={500} /></label>
      <button type="submit">Add</button>
    </form>

    <h2>Tax settings</h2>
    <p className="note">Set these with your accountant. Until a rate is set, the figures that depend on it are not shown rather than guessed.</p>
    <form action={act} className="form admin-form">{hidden}<input type="hidden" name="action" value="settings" />
      <label>VAT rate % (included in prices)<input name="vat_rate_pct" inputMode="decimal" defaultValue={data.settings.vat_rate_pct ?? ""} /></label>
      <label>Income tax rate %<input name="income_tax_rate_pct" inputMode="decimal" defaultValue={data.settings.income_tax_rate_pct ?? ""} /></label>
      <label>Default USD → EUR rate<input name="usd_to_eur" inputMode="decimal" defaultValue={data.settings.usd_to_eur ?? ""} /></label>
      <button type="submit">Save settings</button>
    </form>

    <h2>Entries ({data.entries.length}{data.truncated ? ", first 500" : ""})</h2>
    <div className="table-wrap"><table className="data">
      <thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Vendor</th><th className="r">Amount</th><th className="r">EUR</th><th>Note</th><th /></tr></thead>
      <tbody>{data.entries.map((e) => <tr key={e.id}>
        <td>{e.occurred_on}</td><td className={e.kind === "income" ? "ok" : e.kind === "expense" ? "" : "bad"}>{e.kind}</td><td>{e.category}</td><td>{e.vendor}</td>
        <td className="r">{(e.amount_cents / 100).toFixed(2)} {e.currency}</td><td className="r">{money(e.eur_cents)}</td><td>{e.note ?? ""}</td>
        <td>{e.source === "manual" ? <form action={act}>{hidden}<input type="hidden" name="action" value="delete" /><input type="hidden" name="id" value={e.id} /><button className="link" type="submit">Delete</button></form> : <span className="note">{e.source}</span>}</td>
      </tr>)}</tbody>
    </table></div>

    <h2>Recent founder actions</h2>
    <ul>{data.audit.map((a) => <li key={a.id} className="mono">{a.created_at.slice(0, 16).replace("T", " ")} · {a.action}{a.target_user_id ? ` · ${a.target_user_id}` : ""}</li>)}</ul>
  </div>;
}

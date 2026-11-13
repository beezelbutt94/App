import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffCanSeeFinancials, staffDashboardLinks } from "@/lib/staffNav";
import { formatBytes, loadDashboard, resolveErrors, resolveStoreRequest, resolveTicket, ticketCounts } from "@/lib/dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

const eur = (n: number) => `€${n.toLocaleString("en-IE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd = (n: number, digits = 2) => `$${Number(n).toFixed(digits)}`;
const int = (n: number) => Number(n).toLocaleString("en-IE");
const when = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") : "—");

async function resolve(form: FormData) {
  "use server";
  await requireAdmin();
  const fingerprint = String(form.get("fingerprint") ?? "");
  if (fingerprint) await resolveErrors(fingerprint);
  revalidatePath("/admin");
}

async function resolveRequest(form: FormData) {
  "use server";
  await requireAdmin();
  const id = Number(form.get("id"));
  const status = form.get("status") === "added" ? "added" : "rejected";
  if (Number.isInteger(id) && id > 0) await resolveStoreRequest(id, status);
  revalidatePath("/admin");
}

async function closeTicket(form: FormData) {
  "use server";
  await requireAdmin();
  const id = Number(form.get("id"));
  const note = String(form.get("note") ?? "").trim().slice(0, 500) || null;
  if (Number.isInteger(id) && id > 0) await resolveTicket(id, note);
  revalidatePath("/admin");
}

const TAG_LABEL: Record<string, string> = {
  billing: "Billing", bad_recipe: "Bad recipe", store_data: "Store / price", app_bug: "App bug", other: "Other",
};

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="card kpi"><div className="label">{label}</div><div className="value num">{value}</div>{sub && <div className="sub">{sub}</div>}</div>;
}

export default async function Dashboard() {
  // In staff mode, a moderator never fetches financial aggregates or user-level AI costs.
  // This branch is server-side, and every linked page rechecks its own capability.
  if (process.env.STAFF_RBAC_ENABLED === "1") {
    const staff = await requireStaff("dashboard.read");
    if (!staffCanSeeFinancials(staff)) {
      return <main className="wrap admin" style={{ paddingTop: 28, paddingBottom: 72 }}>
        <h1>KoShiYam · Работно пространство</h1>
        <p>Потвърден профил: {staff.email}</p>
        <p className="note">Роля: {staff.role} · Маркер за отчетност: {staff.marker}</p>
        <h2>Разрешени раздели</h2>
        <nav aria-label="Разрешени административни функции">
          <ul>{staffDashboardLinks(staff).map(item => <li key={item.href}>
            <a href={item.href}>{item.title}</a>
          </li>)}</ul>
        </nav>
        <p className="note">Достъпът до абонаменти, финансови показатели, роли и аварийни операции е ограничен.</p>
        <form action="/admin/sign-out" method="post"><button type="submit">Изход</button></form>
      </main>;
    }
  }
  const { email, role, marker } = await requireAdmin();
  const { metrics: m, scrapers, costs, errors, failedEvents, infra, storeRequests, tickets, glitches } = await loadDashboard();
  const changedShare = infra.scraper_24h.rows_written + infra.scraper_24h.rows_unchanged > 0
    ? Math.round((100 * infra.scraper_24h.rows_written) / (infra.scraper_24h.rows_written + infra.scraper_24h.rows_unchanged))
    : 0;
  const plans = Object.entries(m.subscriptions_by_plan).map(([p, n]) => `${p} ${n}`).join(" · ") || "none";

  return (
    <div className="wrap admin">
      <div className="bar">
        <h1>КоШиЯм admin</h1>
        {role === "owner" && <a className="btn secondary" href="/admin/team">Екип и разрешения</a>}
        {role === "owner" && <a className="btn secondary" href="/admin/entitlements">Подарени абонаменти</a>}
        {role === "owner" && <a className="btn secondary" href="/admin/premium">Premium разрешения</a>}
        <a className="btn secondary" href="/admin/catalog">Product catalog & integration planner</a>
        <a href="/admin/board">Expert board</a>
        <a href="/admin/community">Forum moderation</a>
        <a href="/admin/media">Videos & brochures</a>
        <form action="/admin/sign-out" method="post"><span className="note">{email}{marker ? ` · ${marker}` : ""} · </span><button className="link" type="submit">Sign out</button></form>
      </div>

      <div className="kpis">
        <Kpi label="MRR" value={eur(m.mrr_eur)} sub="active, not cancelling" />
        <Kpi label="Active subscriptions" value={int(m.active_subscriptions)} sub={plans} />
        <Kpi label="Users" value={int(m.users_total)} sub={`+${int(m.users_30d)} in 30 days`} />
        <Kpi label="Refunds (30 d)" value={int(m.refunds_30d)} />
        <Kpi label="Menus (7 d)" value={int(m.menus_7d)} sub={`${int(m.menus_failed_7d)} failed`} />
        <Kpi label="AI cost (30 d)" value={usd(m.ai_cost_usd_30d)} sub={`${usd(m.ai_cost_usd_per_menu_30d, 4)} per menu`} />
        <Kpi label="Open errors (24 h)" value={int(m.open_errors_24h)} />
      </div>

      <h2>Scrapers (7 days)</h2>
      <div className="table-wrap">
        {scrapers.length === 0 ? <div className="empty">No scraper runs recorded.</div> : (
          <table className="data">
            <thead><tr><th>Chain</th><th>Source</th><th className="r">Runs</th><th className="r">OK</th><th className="r">Degraded</th><th className="r">Failed</th><th className="r">Success</th><th>Last OK</th><th>Last error</th></tr></thead>
            <tbody>{scrapers.map((s) => (
              <tr key={`${s.source}-${s.chain_code}`}>
                <td>{s.chain_code}</td><td>{s.source}</td><td className="r">{int(s.runs)}</td><td className="r">{int(s.ok)}</td>
                <td className="r">{int(s.degraded)}</td><td className="r">{int(s.failed)}</td>
                <td className={`r ${(s.success_rate ?? 0) >= 90 ? "ok" : "bad"}`}>{s.success_rate ?? 0}%</td>
                <td>{when(s.last_ok)}</td><td className="mono">{s.last_error ?? ""}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <h2>AI cost per user (30 days, top 20)</h2>
      <div className="table-wrap">
        {costs.length === 0 ? <div className="empty">No AI usage recorded.</div> : (
          <table className="data">
            <thead><tr><th>User</th><th className="r">Menus</th><th className="r">Calls</th><th className="r">Input tok.</th><th className="r">Output tok.</th><th className="r">Cost</th></tr></thead>
            <tbody>{costs.map((c) => (
              <tr key={c.user_id ?? "none"}>
                <td>{c.email ?? <span className="note">{c.user_id ?? "system (normalisation)"}</span>}</td>
                <td className="r">{int(c.menus)}</td><td className="r">{int(c.calls)}</td>
                <td className="r">{int(c.input_tokens)}</td><td className="r">{int(c.output_tokens)}</td><td className="r">{usd(c.cost_usd, 4)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <h2>Open errors</h2>
      <div className="table-wrap">
        {errors.length === 0 ? <div className="empty">No unresolved errors.</div> : (
          <table className="data">
            <thead><tr><th>Last seen</th><th>Source</th><th>Route</th><th>Message</th><th className="r">Count</th><th /></tr></thead>
            <tbody>{errors.map((e) => (
              <tr key={e.fingerprint}>
                <td>{when(e.last_seen)}</td>
                <td className={e.level === "warning" ? "" : "bad"}>{e.source} · {e.level}</td>
                <td className="mono">{e.route ?? ""}</td><td className="mono">{e.message}</td>
                <td className="r">{int(e.count)}</td>
                <td><form action={resolve}><input type="hidden" name="fingerprint" value={e.fingerprint} /><button className="link" type="submit">Resolve</button></form></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <h2>Infrastructure</h2>
      <div className="kpis">
        <Kpi label="Database size" value={formatBytes(infra.database_bytes)} sub="Supabase plan limit applies" />
        <Kpi label="Scraper traffic (24 h)" value={formatBytes(infra.scraper_24h.bytes)} sub={`${formatBytes(infra.scraper_30d.bytes)} in 30 days`} />
        <Kpi label="Proxy traffic (30 d)" value={formatBytes(infra.scraper_30d.proxy_bytes)} sub={infra.scraper_30d.proxy_bytes ? "billed by the proxy provider" : "no proxy in use"} />
        <Kpi label="Prices changed (24 h)" value={`${changedShare}%`} sub={`${int(infra.scraper_24h.rows_written)} written · ${int(infra.scraper_24h.rows_unchanged)} unchanged`} />
        <Kpi label="Stores" value={int(Object.values(infra.stores_by_chain).reduce((a, b) => a + b, 0))}
          sub={`${Object.entries(infra.stores_by_chain).map(([c, n]) => `${c} ${n}`).join(" · ")}${infra.stores_without_location ? ` · ${infra.stores_without_location} not on map` : ""}`} />
      </div>
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="data">
          <thead><tr><th>Largest tables</th><th className="r">Rows</th><th className="r">Size</th></tr></thead>
          <tbody>{infra.tables.map((t) => (
            <tr key={t.name}><td className="mono">{t.name}</td><td className="r">{int(Math.max(0, t.rows))}</td><td className="r">{formatBytes(t.bytes)}</td></tr>
          ))}</tbody>
        </table>
      </div>

      <h2>Reported issues ({int(tickets.length)} open)</h2>
      <div className="sub" style={{ marginBottom: 8 }}>
        {ticketCounts(tickets).map(([tag, n]) => `${TAG_LABEL[tag] ?? tag} ${n}`).join(" · ")}
      </div>
      <div className="table-wrap">
        {tickets.length === 0 ? <div className="empty">No open tickets.</div> : (
          <table className="data">
            <thead><tr><th>Received</th><th>Tag</th><th>Message</th><th>Context</th><th /></tr></thead>
            <tbody>{tickets.map((t) => (
              <tr key={t.id}>
                <td>{when(t.created_at)}</td>
                <td><span className={`tag tag-${t.tag}`}>{TAG_LABEL[t.tag] ?? t.tag}</span></td>
                <td style={{ whiteSpace: "pre-wrap", maxWidth: 420 }}>{t.message}</td>
                <td className="mono">
                  {[t.recipe_name && `recipe: ${t.recipe_name}`, t.menu_id && `menu ${t.menu_id.slice(0, 8)}`,
                    t.app_version && `v${t.app_version}`, t.device, t.locale, `user ${t.user_id.slice(0, 8)}`].filter(Boolean).join(" · ")}
                </td>
                <td>
                  <form action={closeTicket} style={{ display: "flex", gap: 4 }}>
                    <input type="hidden" name="id" value={t.id} />
                    <input name="note" placeholder="note" aria-label="Resolution note" style={{ width: 110 }} />
                    <button className="link" type="submit">Resolve</button>
                  </form>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <h2>Quarantined glitch prices, last 7 days ({int(glitches.length)})</h2>
      <div className="table-wrap">
        {glitches.length === 0 ? <div className="empty">None: no price fell more than 80 % below its 30-day average.</div> : (
          <table className="data">
            <thead><tr><th>Observed</th><th>Chain</th><th>Product</th><th>Why</th></tr></thead>
            <tbody>{glitches.map((g) => (
              <tr key={g.id}>
                <td>{when(g.observed_at)}</td><td>{g.products?.chain_code ?? ""}</td>
                <td>{g.products?.raw_name ?? ""}</td><td className="mono">{g.quarantine_reason ?? ""}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <h2>Missing-store requests ({int(infra.open_store_requests)} open)</h2>
      <div className="table-wrap">
        {storeRequests.length === 0 ? <div className="empty">No open requests.</div> : (
          <table className="data">
            <thead><tr><th>Received</th><th>Chain</th><th>City</th><th>Note</th><th /></tr></thead>
            <tbody>{storeRequests.map((r) => (
              <tr key={r.id}>
                <td>{when(r.created_at)}</td><td>{r.chain_code ?? "any"}</td><td>{r.city}</td><td>{r.note ?? ""}</td>
                <td>
                  <form action={resolveRequest} style={{ display: "inline" }}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="added" /><button className="link" type="submit">Added</button></form>{" · "}
                  <form action={resolveRequest} style={{ display: "inline" }}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="rejected" /><button className="link" type="submit">Reject</button></form>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <h2>Failed Stripe webhook events</h2>
      <div className="table-wrap">
        {failedEvents.length === 0 ? <div className="empty">None.</div> : (
          <table className="data">
            <thead><tr><th>Received</th><th>Type</th><th>Event</th><th>Error</th></tr></thead>
            <tbody>{failedEvents.map((ev) => (
              <tr key={ev.id}><td>{when(ev.received_at)}</td><td>{ev.type}</td><td className="mono">{ev.id}</td><td className="mono">{ev.error}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}

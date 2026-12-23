import { requireAdmin } from "@/lib/admin";
import { apiBaseUrl } from "@/lib/config";
import { loadDashboard } from "@/lib/dashboard";
import { serviceStatus } from "@/lib/serviceStatus";

export const dynamic = "force-dynamic";
export const metadata = { title: "Service status" };

async function publicJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return response.ok ? (await response.json()) as Record<string, unknown> : null;
  } catch { return null; }
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="card kpi"><div className="label">{label}</div><div className="value">{value}</div>{sub && <div className="sub">{sub}</div>}</div>;
}

export default async function ServiceStatus() {
  await requireAdmin();
  const healthUrl = `${apiBaseUrl()}/api/health`;
  const [health, version, provider, dashboard] = await Promise.all([
    publicJson(healthUrl),
    publicJson(`${apiBaseUrl()}/api/version`),
    publicJson("https://admin.koshiyam.app/admin/auth/provider"),
    loadDashboard().catch(() => null),
  ]);
  const status = serviceStatus({ health, version, provider,
    openErrors: dashboard ? dashboard.errors.reduce((n, error) => n + error.count, 0) : null,
    openTickets: dashboard ? dashboard.tickets.length : null });

  return (
    <div className="wrap admin">
      <div className="bar">
        <h1>Service status</h1>
        <a href="/admin">Dashboard</a>
      </div>
      <p className="note">Read just now from the public health and version endpoints and from the dashboard API. A value that could not be read is shown as unverified, never as healthy.</p>
      <div className="kpis">
        <Tile label="API" value={status.api} sub={healthUrl} />
        <Tile label="Recipe library" value={status.recipes} sub="recipes the planner can use" />
        <Tile label="AI gateway" value={status.aiGateway} sub="the recipe library works without it" />
        <Tile label="Open errors" value={status.openErrors} sub="see the dashboard" />
        <Tile label="Open tickets" value={status.openTickets} sub="see the dashboard" />
        <Tile label="Google sign-in" value={status.google} sub="enabled is not the same as tested" />
        <Tile label="Android app" value={status.apkVersion} sub="latest version the API announces" />
      </div>
      <h2>What this page does not prove</h2>
      <p>A reachable site and API do not prove a real sign-up, Google sign-in, a payment, an app update on a phone or legal approval. Those checks stay with a person and need evidence.</p>
      <p>
        <a href="https://github.com/beezelbutt94/App/blob/main/docs/LAUNCH_CHECKLIST.md">Launch checklist</a>{" · "}
        <a href="https://github.com/beezelbutt94/App/actions/workflows/operations-swarm.yml">Operations reports</a>{" · "}
        <a href="https://github.com/beezelbutt94/App/pulls">Open pull requests</a>
      </p>
    </div>
  );
}

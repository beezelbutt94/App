import { requireAdmin } from "@/lib/admin";
import { loadDashboard } from "@/lib/dashboard";
import { loadCatalog } from "@/lib/catalogData";
import { apiBaseUrl } from "@/lib/config";
import CatalogWorkspace from "./CatalogWorkspace";

export const dynamic = "force-dynamic";
export const metadata = { title: "Product Catalog" };

export interface CatalogOperations {
  apiReady: boolean | null;
  /** The health endpoint that apiReady was read from (follows API_BASE_URL). */
  apiHealthUrl: string;
  pricesFresh: Record<string, boolean>;
  aiGateway: string;
  openErrors: number | null;
  openTickets: number | null;
  googleEnabled: boolean | null;
  apkVersion: string | null;
  reportAvailable: boolean;
}

async function publicJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return response.ok ? (await response.json()) as Record<string, unknown> : null;
  } catch { return null; }
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const [catalog, health, version, provider, dashboard] = await Promise.all([
    loadCatalog(await searchParams),
    publicJson(`${apiBaseUrl()}/api/health`),
    publicJson(`${apiBaseUrl()}/api/version`),
    publicJson("https://admin.koshiyam.app/admin/auth/provider"),
    loadDashboard().catch(() => null),
  ]);
  const fresh = health?.price_data_fresh;
  const pricesFresh: Record<string, boolean> = {};
  if (fresh && typeof fresh === "object" && !Array.isArray(fresh)) {
    for (const [key, value] of Object.entries(fresh)) {
      if (typeof value === "boolean") pricesFresh[key] = value;
    }
  }
  const ai = health?.ai;
  const operations: CatalogOperations = {
    apiReady: typeof health?.ok === "boolean" ? health.ok : null,
    apiHealthUrl: `${apiBaseUrl()}/api/health`,
    pricesFresh,
    aiGateway: ai && typeof ai === "object" && !Array.isArray(ai)
      && typeof (ai as Record<string, unknown>).gateway === "string"
      ? String((ai as Record<string, unknown>).gateway) : "unknown",
    openErrors: dashboard ? dashboard.errors.reduce((n, error) => n + error.count, 0) : null,
    openTickets: dashboard ? dashboard.tickets.length : null,
    googleEnabled: typeof provider?.enabled === "boolean" ? provider.enabled : null,
    apkVersion: typeof version?.latest_version_name === "string" ? version.latest_version_name : null,
    reportAvailable: dashboard !== null,
  };
  return <CatalogWorkspace snapshot={catalog} operations={operations} />;
}

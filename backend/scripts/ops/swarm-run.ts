/** Fixed-URL, read-only probes. Emits no credentials or user-provided incident messages. */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { priceSignals } from "../../src/priceSignals.ts";
import { assess, renderReport, allowScraperRetry, evaluateSourceCi, landingStatus, LEGAL_ROUTES, legalStatus, type Check, type Role, type Status, type Owner, type WorkflowRun } from "./swarm-core.ts";

const SITE = "https://koshiyam.app";
const ADMIN = "https://admin.koshiyam.app";
const API = "https://api.koshiyam.app";
const REPO = "https://api.github.com/repos/beezelbutt94/App";
const ACTIONS = "https://github.com/beezelbutt94/App/actions";
const LIMIT = 128 * 1024;
const MAX_APK = 25 * 1024 * 1024;

const check = (role: Role, id: string, status: Status, detail: string, evidence: string,
  remedy: string, verify: string, owner: Owner = "agent", launchBlocker = false): Check =>
  ({ role, id, status, detail, evidence, remedy, verify, owner, launchBlocker });
const obj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const str = (v: unknown): string => typeof v === "string" ? v : "";
const num = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0;

/** Bound even chunked network responses, not only Content-Length. */
async function bodyLimited(res: Response, limit = LIMIT): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, content = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("oversized upstream payload");
      content += decoder.decode(value, { stream: true });
    }
    return content + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
/**
 * The first `limit` bytes of a page, without failing on longer pages. The homepage is ~90 KB of
 * HTML; a hard size limit made its check "unknown" on every run although the brand name sits in
 * <title> near the top.
 */
async function bodyPrefix(res: Response, limit = LIMIT): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, content = "";
  try {
    while (size < limit) {
      const { done, value } = await reader.read();
      if (done) return content + decoder.decode();
      const chunk = value.subarray(0, limit - size);
      size += chunk.byteLength;
      content += decoder.decode(chunk, { stream: true });
    }
    // Cut at the limit: a character split across the cut is dropped, never decoded as garbage.
    return content;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
async function fetchUrl(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(12000) });
}
async function fetchJson(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const res = await fetchUrl(url, init);
  if (!res.ok) throw new Error("HTTP response unavailable");
  return obj(JSON.parse(await bodyLimited(res)));
}
async function gh(path: string): Promise<Record<string, unknown>> {
  const key = process.env.GH_TOKEN;
  if (!key) throw new Error("GitHub token missing");
  return fetchJson(REPO + "/" + path, {
    headers: { Authorization: "Bearer " + key, Accept: "application/vnd.github+json", "User-Agent": "KoShiYam-Operations-Swarm" },
  });
}
async function guard(role: Role, id: string, evidence: string, remedy: string, verify: string,
  run: () => Promise<{ status: Status; detail: string }>, owner: Owner = "agent", blocker = false): Promise<Check> {
  try {
    const result = await run();
    return check(role, id, result.status, result.detail, evidence, remedy, verify, owner, blocker);
  } catch {
    // Unexpected errors are unknown, NEVER a successful result or a fake live failure.
    return check(role, id, "unknown", "Probe could not establish current status", evidence, remedy, verify, owner, blocker);
  }
}

async function apkHash(url: string): Promise<{ sha256: string; bytes: number; status: number }> {
  const res = await fetchUrl(url);
  if (!res.ok || !res.body) throw new Error("APK unavailable");
  if (num(Number(res.headers.get("content-length"))) > MAX_APK) throw new Error("APK too large");
  const reader = res.body.getReader();
  const sha = createHash("sha256");
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_APK) throw new Error("APK too large");
      sha.update(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return { sha256: sha.digest("hex"), bytes, status: res.status };
}

async function collect(): Promise<{ checks: Check[]; retryAllowed: boolean; staleChains: string[] }> {
  const checks: Check[] = [];
  const push = (c: Check) => { checks.push(c); };
  const landing = await guard("website", "landing", SITE, "Investigate web deployment and DNS", "GET / must serve KoShiYam", async () => {
    const res = await fetchUrl(SITE);
    return landingStatus(res.status, res.ok ? await bodyPrefix(res, 64 * 1024) : "");
  }, "agent", true);
  push(landing);
  // Public routes are independently checked: a healthy homepage cannot mask 404 product pages.
  // None of these probes sends user credentials or requests account creation.
  const routes = [
    { id: "public_login", path: "/app/login", phrase: "КоШиЯм", remedy: "Restore the public login route and test email/Google login separately" },
    { id: "forum", path: "/forum", phrase: "Форум", remedy: "Restore the public forum route without exposing private posts" },
    { id: "media", path: "/media", phrase: "Видеа", remedy: "Restore the moderated media route" },
    { id: "blog", path: "/blog", phrase: "blog", remedy: "Publish the reviewed public blog or remove it from announced navigation" },
  ] as const;
  for (const route of routes) {
    push(await guard("website", route.id, SITE + route.path, route.remedy,
      "GET " + route.path + " must return HTTP 200 with HTML, not a 404 or redirect", async () => {
        const res = await fetchUrl(SITE + route.path);
        const type = res.headers.get("content-type") ?? "";
        // HTTP status and HTML are observable without relying on translated copy.
        // No script execution; do not fetch beyond the fixed origin.
        return {
          status: res.status === 200 && type.includes("text/html") ? "pass" : "fail",
          detail: "Public " + route.path + " HTTP " + res.status + "; HTML: " + type.includes("text/html"),
        };
      }, "agent", true));
  }
  push(await guard("website", "legal", SITE + "/terms", "Verify operator contacts, dates and approval of both languages",
    "Check all eight public policy pages for their approval markers", async () => {
      // Stop at the first unverified page. A pass needs all eight responses.
      for (const route of LEGAL_ROUTES) {
        const res = await fetchUrl(SITE + route.path);
        const result = legalStatus(res.status, res.ok ? await bodyLimited(res, 4 * LIMIT) : "", route.id);
        if (result.status !== "pass") return result;
      }
      return { status: "pass", detail: "All eight policy pages report approval" };
    }, "owner", true));
  push(await guard("website", "admin_login", ADMIN + "/login", "Restore administrative web deployment",
    "GET /login must return the login form", async () => {
      const res = await fetchUrl(ADMIN + "/login");
      const body = res.ok ? await bodyLimited(res, 64 * 1024) : "";
      return { status: res.status === 200 && body.includes("admin") ? "pass" : "fail", detail: "Admin login HTTP " + res.status };
    }, "agent", true));

  let health: Record<string, unknown> | null = null;
  try { health = await fetchJson(API + "/api/health"); } catch { /* unknown below */ }
  const apiGood = health?.ok === true;
  push(check("api", "health", apiGood ? "pass" : "unknown",
    apiGood ? "Production health reports ok=true" : "API health could not be verified",
    API + "/api/health", "Restore API deployment and database access", "GET /api/health returns ok=true", "agent", true));
  const gateway = str(obj(health?.ai).gateway);
  const plannerMode = str(obj(health?.planner).mode);
  const noAiNeeded = plannerMode === "library" && obj(health?.readiness).normalization === "disabled";
  push(check("api", "ai_gateway", noAiNeeded ? "pass" : !gateway || plannerMode === "ai" ? "unknown" : "warn",
    noAiNeeded ? "Library-only planner and AI normalization disabled. Model access untested." : gateway ? "Gateway credit: " + (gateway === "ready" ? "available" : gateway) + ". Model access unverified." : "AI gateway result unavailable",
    API + "/api/health", "Keep library planner available and check model permission only if AI use is approved",
    "Gateway readiness and a controlled menu test", "owner", false));
  push(await guard("api", "planner", API + "/api/plan/generate", "Disable anonymous menu generation; enforce authorization",
    "Anonymous POST /api/plan/generate must return 401", async () => {
      const res = await fetchUrl(API + "/api/plan/generate", {
        method: "POST", headers: { "content-type": "application/json" }, body: "{}",
      });
      return { status: res.status === 401 ? "pass" : "fail", detail: "Unauthenticated planner HTTP " + res.status };
    }, "agent", true));

  const freshness = obj(health?.price_data_fresh);
  const signals = priceSignals(freshness, obj(health?.readiness).price_checks_unavailable);
  const staleChains = signals.stale;
  push(check("data", "price_freshness", signals.missing.length ? "unknown" : staleChains.length ? "warn" : "pass",
    "Chain freshness only. Unverified: " + (signals.missing.join(", ") || "none") + ". Stale: " + (staleChains.join(", ") || "none"),
    API + "/api/health", "Check the last ingestion log and price rows; run the existing pipeline only when safe",
    "All expected chains report fresh with sample price provenance", "agent", true));
  const recipes = num(obj(health?.planner).library_recipes);
  push(check("data", "recipe_coverage", !health ? "unknown" : recipes >= 100 ? "pass" : "warn",
    health ? recipes + " recipes available; not an editorial or allergy-safety sign-off" : "Recipe count unavailable",
    API + "/api/health", "Review recipe tests and editorial coverage without inventing recipes",
    "Recipe library >=100 and domain tests pass", "agent"));

  let scraperRuns: WorkflowRun[] = [];
  push(await guard("scraper", "scheduled_ingestion", ACTIONS + "/workflows/scrapers.yml", "Restore Nightly prices workflow and its DATABASE_URL secret",
    "Successful scheduled ingestion in the last 48 hours, with fresh prices", async () => {
      const data = await gh("actions/workflows/scrapers.yml/runs?per_page=10");
      const runs = Array.isArray(data.workflow_runs) ? data.workflow_runs.map(obj) : [];
      scraperRuns = runs.map((r) => ({
        status: str(r.status), conclusion: typeof r.conclusion === "string" ? r.conclusion : null,
        created_at: str(r.created_at), event: str(r.event),
      }));
      const lastSuccess = scraperRuns.find((r) => r.conclusion === "success");
      const age = lastSuccess ? Date.now() - Date.parse(lastSuccess.created_at) : Infinity;
      return {
        status: !lastSuccess ? "fail" : age < 48 * 3_600_000 ? "pass" : "warn",
        detail: !lastSuccess ? "No successful ingestion found in latest runs" : "Last success age " + Math.max(0, Math.round(age / 3_600_000)) + "h",
      };
    }, "agent", true));

  let metadata: Record<string, unknown> | null = null;
  try { metadata = await fetchJson(SITE + "/download/koshiyam.json"); } catch { /* unknown below */ }
  const sha = str(metadata?.sha256);
  const cert = str(metadata?.certificateSha256);
  const version = num(metadata?.versionCode);
  const provenance = /^[a-f0-9]{64}$/.test(sha) && /^[a-f0-9]{64}$/.test(cert) &&
    /^[a-f0-9]{40}$/.test(str(metadata?.sourceCommit)) && version > 0;
  push(check("android", "apk_provenance", !metadata ? "unknown" : provenance ? "pass" : "fail",
    provenance ? "Signed APK metadata has complete version, certificate and source fields" : "APK metadata absent or invalid",
    SITE + "/download/koshiyam.json", "Restore signed APK provenance metadata", "Match metadata to signed binary and release source", "agent", true));
  push(await guard("android", "apk_bytes", SITE + "/download/koshiyam.apk",
    "Repair the public APK download without publishing a different signing identity",
    "Downloaded SHA-256 and byte size equal the manifest", async () => {
      if (!provenance) return { status: "unknown", detail: "Cannot verify without metadata" };
      const download = await apkHash(SITE + "/download/koshiyam.apk");
      return {
        status: download.sha256 === sha && download.bytes === num(metadata?.sizeBytes) ? "pass" : "fail",
        detail: "HTTP " + download.status + "; byte/hash match: " +
          (download.sha256 === sha && download.bytes === num(metadata?.sizeBytes)),
      };
    }, "agent", true));
  push(await guard("android", "version_alignment", API + "/api/version", "Correct version policy to match published APK",
    "Version endpoint and download metadata must agree", async () => {
      const v = await fetchJson(API + "/api/version");
      return {
        status: provenance && v.latest_version_code === version &&
          v.latest_version_name === metadata?.versionName &&
          v.download_url === SITE + "/download/koshiyam.apk" ? "pass" : "fail",
        detail: "Version API code " + String(v.latest_version_code) + "; public APK code " + version,
      };
    }, "agent", true));
  push(await guard("android", "launch_acceptance", "https://github.com/beezelbutt94/App/blob/main/docs/release/acceptance.json",
    "Complete signed-device acceptance with original keystore and owner approval",
    "All release gates must be approved and independently validated", async () => {
      const file = await gh("contents/docs/release/acceptance.json?ref=main");
      const encoded = str(file.content).replace(/\s/g, "");
      if (file.encoding !== "base64") throw new Error("Unexpected GitHub record encoding");
      const data = obj(JSON.parse(Buffer.from(encoded, "base64").toString("utf8")));
      // A checklist saying approved by itself is insufficient to claim verified launch acceptance.
      return { status: data.status === "approved" ? "warn" : "fail",
        detail: "Release record status: " + str(data.status) + "; signed-device evidence needs independent review" };
    }, "owner", true));

  push(await guard("security", "admin_authorization", ADMIN + "/admin", "Enforce confirmed administrator session, server RBAC and redirect",
    "Unauthenticated GET /admin redirects to login or denies", async () => {
      const res = await fetchUrl(ADMIN + "/admin");
      return { status: [301, 302, 303, 307, 308, 401, 403, 404].includes(res.status) ? "pass" : "fail",
        detail: "Anonymous admin HTTP " + res.status };
    }, "agent", true));
  push(await guard("security", "plan_authorization", API + "/api/plan/generate",
    "Keep JWT verification before subscription, rate and AI logic", "Anonymous planner remains HTTP 401", async () => {
      const res = await fetchUrl(API + "/api/plan/generate", {
        method: "POST", headers: { "content-type": "application/json" }, body: "{}",
      });
      return { status: res.status === 401 ? "pass" : "fail", detail: "Anonymous generation HTTP " + res.status };
    }, "agent", true));
  push(await guard("security", "headers", API + "/api/health", "Reinstate HTTPS security headers at the API edge",
    "Verify HSTS, nosniff and CSP on live response", async () => {
      const res = await fetchUrl(API + "/api/health");
      const h = res.headers;
      const ok = h.has("strict-transport-security") && h.get("x-content-type-options") === "nosniff" &&
        h.has("content-security-policy");
      return { status: res.ok && ok ? "pass" : "fail", detail: "Secure response headers present: " + ok };
    }, "agent", true));
  push(await guard("security", "google_provider", ADMIN + "/admin/auth/provider",
    "Configure KoShiYam-specific Google OAuth in Supabase and Google Cloud",
    "Provider enabled and successful mobile plus web sign-in on a test account", async () => {
      const res = await fetchJson(ADMIN + "/admin/auth/provider");
      return { status: res.enabled === true ? "warn" : "fail",
        detail: "Supabase Google provider enabled: " + String(res.enabled === true) +
          "; a live authentication flow still requires acceptance" };
    }, "owner", true));

  push(await guard("incidents", "core_ci", ACTIONS + "/workflows/ci.yml",
    "Repair failed source CI checks before deploying more changes",
    "All nine required test jobs pass on the exact current main commit", async () => {
      const [data, main] = await Promise.all([
        gh("actions/workflows/ci.yml/runs?branch=main&per_page=4"),
        gh("git/ref/heads/main"),
      ]);
      const runs = Array.isArray(data.workflow_runs) ? data.workflow_runs.map(obj) : [];
      const current = runs[0] ?? {};
      const mainSha = str(obj(main.object).sha);
      // Stale runs must never certify newer main commits.
      if (str(current.head_sha) !== mainSha || current.status !== "completed")
        return evaluateSourceCi(mainSha, { head_sha: str(current.head_sha), status: str(current.status) }, []);
      const runId = num(current.id);
      if (!runId) return { status: "unknown", detail: "No CI run id" };
      const jobData = await gh("actions/runs/" + runId + "/jobs?per_page=100");
      const jobs = Array.isArray(jobData.jobs) ? jobData.jobs.map(obj) : [];
      return evaluateSourceCi(mainSha, { head_sha: str(current.head_sha), status: str(current.status) },
        jobs.map((j) => ({ name: str(j.name), conclusion: str(j.conclusion) })));
    }, "agent", true));

  push(await guard("incidents", "production_incidents", "https://supabase.com/dashboard/project/vrmcostsvticqtyqycky/editor",
    "Triaging application errors and failed menus/webhooks; open reviewed PRs",
    "No unresolved production P0 events in last 24h", async () => {
      const token = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!token) return { status: "unknown", detail: "No protected database monitoring credential configured" };
      const db = createClient("https://vrmcostsvticqtyqycky.supabase.co", token, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
      const [errors, failedMenus, webhooks] = await Promise.all([
        db.from("app_errors").select("id", { head: true, count: "exact" }).is("resolved_at", null).gte("created_at", since),
        db.from("menus").select("id", { head: true, count: "exact" }).eq("status", "failed").gte("created_at", since),
        db.from("stripe_events").select("id", { head: true, count: "exact" }).not("error", "is", null).gte("received_at", since),
      ]);
      if (errors.error || failedMenus.error || webhooks.error) throw new Error("Monitoring query failed");
      const n = (errors.count ?? 0) + (failedMenus.count ?? 0) + (webhooks.count ?? 0);
      return { status: n === 0 ? "pass" : n < 3 ? "warn" : "fail",
        detail: "24h unresolved errors/failed menus/webhooks count: " + n };
    }, "agent", true));

  return { checks, retryAllowed: allowScraperRetry(staleChains, scraperRuns, Date.now()), staleChains };
}

async function main() {
  const { checks, retryAllowed, staleChains } = await collect();
  const report = assess(checks, process.env.GITHUB_SHA ?? "unknown");
  await mkdir("ops-report", { recursive: true });
  await Promise.all([
    writeFile("ops-report/swarm.json", JSON.stringify(report, null, 2) + "\n"),
    writeFile("ops-report/swarm.md", renderReport(report)),
  ]);
  if (process.env.GITHUB_OUTPUT) {
    // Automation is opt-in and also guarded by the source workflow's time/success checks.
    const enabled = process.env.ENABLE_SCRAPER_RETRY === "true";
    const output = "critical=" + (report.status === "critical") + "\nretry_scrapers=" +
      (enabled && retryAllowed && staleChains.length > 0) + "\n";
    const { appendFile } = await import("node:fs/promises");
    await appendFile(process.env.GITHUB_OUTPUT, output);
  }
  console.log("Operation Swarm:", report.status, "score:", report.score,
    "launch:", report.launchReady ? "READY" : "HOLD",
    "blocked checks:", report.problems.length, "stale chains:", staleChains.length);
}

main().catch(() => {
  // Collector itself failed; never report health or trigger a job from an incomplete run.
  console.error("Operation Swarm collector failed; no success report was produced");
  process.exitCode = 1;
});

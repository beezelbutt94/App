/**
 * KoShiYam Operation Swarm policy. No agent may grant itself points, edit launch gates,
 * execute SQL, change billing, publish APKs, or merge its own pull request.
 *
 * Scores represent VERIFIED USER OUTCOMES, not activity, token usage or task volume.
 */
export const ROLES = ["website", "api", "data", "scraper", "android", "security", "incidents"] as const;
export type Role = typeof ROLES[number];
export type Status = "pass" | "warn" | "fail" | "unknown";
export type Owner = "agent" | "owner";

export const REQUIRED: Record<Role, readonly string[]> = {
  website: ["landing", "legal", "admin_login", "user_login", "user_session_gate", "community", "media"],
  api: ["health", "planner", "ai_gateway"],
  data: ["price_freshness", "recipe_coverage"],
  scraper: ["scheduled_ingestion"],
  android: ["apk_provenance", "apk_bytes", "version_alignment", "launch_acceptance"],
  security: ["admin_authorization", "plan_authorization", "headers", "google_provider"],
  incidents: ["core_ci", "production_incidents"],
};

export interface Check {
  role: Role;
  id: string;
  status: Status;
  detail: string;
  evidence: string;
  remedy: string;
  verify: string;
  owner: Owner;
  /** A warning on a mandatory P0 gate still blocks launch; a PASS is never assumed. */
  launchBlocker?: boolean;
}
export interface Assessment {
  role: Role;
  score: number;
  checks: Check[];
  problems: Check[];
}
export interface SwarmReport {
  generatedAt: string;
  sourceCommit: string;
  score: number;
  launchReady: boolean;
  status: "healthy" | "degraded" | "critical";
  agents: Assessment[];
  problems: Check[];
  recommendations: Check[];
}

/** Scores are computed by the independent orchestrator on a FIXED checklist. */
export function assess(checks: Check[], commit: string, generatedAt = new Date().toISOString()): SwarmReport {
  const found = new Map<string, Check>();
  for (const check of checks) {
    if (!REQUIRED[check.role].includes(check.id)) throw new Error("Unexpected agent evidence: " + check.role + "/" + check.id);
    const key = check.role + "/" + check.id;
    if (found.has(key)) throw new Error("Duplicate agent evidence: " + key);
    found.set(key, check);
  }
  const agents = ROLES.map((role): Assessment => {
    const actual = REQUIRED[role].map((id): Check => {
      const check = found.get(role + "/" + id);
      if (!check) return {
        role, id, status: "unknown", detail: "No verified result collected",
        evidence: "https://github.com/beezelbutt94/App/actions",
        remedy: "Restore this probe and review its failed run", verify: "A fresh run must supply valid evidence",
        owner: "agent", launchBlocker: true,
      };
      // Unverifiable claims NEVER earn a pass or a reward.
      if (!/^https:\/\/[^\s]+$/.test(check.evidence)) {
        return { ...check, status: "unknown", detail: "Evidence URL is missing or invalid" };
      }
      return check;
    });
    const points: Record<Status, number> = { pass: 100, warn: 50, fail: 0, unknown: 0 };
    let score = Math.round(actual.reduce((n, check) => n + points[check.status], 0) / actual.length);
    if (actual.some((c) => c.status === "fail" && c.launchBlocker)) score = Math.min(score, 40);
    return { role, score, checks: actual, problems: actual.filter((c) => c.status !== "pass") };
  });
  const problems = agents.flatMap((a) => a.problems);
  const failed = problems.some((p) => p.status === "fail");
  const launchBlocked = problems.some((p) => p.launchBlocker || p.status === "unknown");
  const score = Math.round(agents.reduce((sum, a) => sum + a.score, 0) / agents.length);
  return {
    generatedAt, sourceCommit: commit, score: failed ? Math.min(score, 49) : score,
    launchReady: !launchBlocked && problems.length === 0,
    status: failed ? "critical" : problems.length ? "degraded" : "healthy",
    agents, problems, recommendations: [...problems].sort((a, b) =>
      Number(Boolean(b.launchBlocker)) - Number(Boolean(a.launchBlocker)) ||
      ({ fail: 0, unknown: 1, warn: 2, pass: 3 }[a.status] - { fail: 0, unknown: 1, warn: 2, pass: 3 }[b.status])),
  };
}

/**
 * Public, non-authenticated web smoke gates. They only inspect response metadata and
 * anonymous UI markers: never log cookies, response bodies or customer records.
 *
 * A 200 HTML shell is NOT a pass if it says the database content is unavailable.
 */
export type PublicWebSurface = "user_login" | "user_session_gate" | "community" | "media";
export function evaluatePublicWebSurface(
  surface: PublicWebSurface, status: number, body: string, location: string | null,
): { status: "pass" | "fail" | "unknown"; detail: string } {
  let ok = false;
  if (surface === "user_login") {
    ok = status === 200 && body.includes("Вход в КоШиЯм") &&
      body.includes("Продължи с Google") && body.includes('id="web-email"');
    // Static HTML may omit the hydrated login form. Keep launch blocked without
    // falsely reporting an outage; a browser must verify the interactive controls.
    if (!ok && status === 200 && body.includes("Вход в КоШиЯм")) {
      return { status: "unknown", detail: "user_login HTTP shell loaded; browser verification of the hydrated form is required" };
    }
  } else if (surface === "user_session_gate") {
    // A signed-out visitor must never see a private menu or a generic 200 page.
    try {
      const url = new URL(location ?? "", "https://koshiyam.app");
      ok = status >= 300 && status < 400 && url.origin === "https://koshiyam.app" &&
        url.pathname === "/app/login";
    } catch {
      ok = false;
    }
  } else if (surface === "community") {
    ok = status === 200 && body.includes("Форум на КоШиЯм") &&
      !body.includes("Форумът временно не е достъпен");
  } else if (surface === "media") {
    ok = status === 200 && body.includes("Видеа и брошури") &&
      !body.includes("Съдържанието временно не може да се зареди");
  }
  return { status: ok ? "pass" : "fail",
    detail: surface + " anonymous HTTP " + status + (ok ? " matched contract" : " missing/incorrect UI or access gate") };
}

export const REQUIRED_SOURCE_CI_JOBS = [
  "secrets", "ops-integrity", "backend", "web", "android", "scrapers",
  "database", "apk-download", "release-quality",
] as const;

/** No stale run and no absent/skipped/failed job can certify the current main source. */
export function evaluateSourceCi(
  mainSha: string,
  run: { head_sha?: string; status?: string },
  jobs: Array<{ name?: string; conclusion?: string }>,
): { status: "pass" | "fail" | "unknown"; detail: string } {
  if (!/^[a-f0-9]{40}$/.test(mainSha))
    return { status: "unknown", detail: "Current main commit could not be verified" };
  if (run.head_sha !== mainSha)
    return { status: "fail", detail: "Latest CI run does not match current main source" };
  if (run.status !== "completed")
    return { status: "unknown", detail: "Current main CI run is not complete" };
  const succeeded = new Set(jobs.filter((job) => job.conclusion === "success").map((job) => job.name));
  const incomplete = REQUIRED_SOURCE_CI_JOBS.filter((name) => !succeeded.has(name));
  return incomplete.length
    ? { status: "fail", detail: "Unsuccessful quality jobs: " + incomplete.join(", ") }
    : { status: "pass", detail: "All nine source CI quality jobs passed on current main" };
}

export interface WorkflowRun {
  status: string;
  conclusion: string | null;
  created_at: string;
  event: string;
}

/** ONE safe scraper retry per 12h. Never restart on a recent failure or while a run is active. */
export function allowScraperRetry(staleChains: string[], runs: WorkflowRun[], nowMs: number): boolean {
  if (!staleChains.length || !runs.length) return false;
  if (runs.some((r) => r.status !== "completed")) return false;
  const recent = runs.filter((r) => Number.isFinite(Date.parse(r.created_at)))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  if (!recent.length || recent[0]?.conclusion !== "success") return false;
  return nowMs - Date.parse(recent[0].created_at) > 12 * 3_600_000;
}

function safe(text: string): string {
  return text.replace(/[\r\n|]/g, " ").replace(/</g, "&lt;").replace(/>/g, "&gt;").slice(0, 300);
}

/** No raw customer or third-party payloads appear in the issue/artifact report. */
export function renderReport(report: SwarmReport): string {
  const out = [
    "# KoShiYam Operation Swarm",
    "",
    `Checked: ${report.generatedAt} · Source: \`${report.sourceCommit}\``,
    `Operations score: **${report.score}/100** · Health: **${report.status}** · Launch gate: **${report.launchReady ? "READY" : "HOLD"}**`,
    "",
    "The reward score is calculated independently from fixed verified checks. It cannot override security or release gates.",
    "",
    "| Agent | Score | Passing | Warn | Fail | Unknown |",
    "|---|---:|---:|---:|---:|---:|",
    ...report.agents.map((a) =>
      `| ${a.role} | ${a.score}/100 | ${a.checks.filter((c) => c.status === "pass").length} | ${a.checks.filter((c) => c.status === "warn").length} | ${a.checks.filter((c) => c.status === "fail").length} | ${a.checks.filter((c) => c.status === "unknown").length} |`),
    "",
    "## Actionable findings (P0/blocked first)",
    "",
  ];
  if (!report.problems.length) out.push("All defined probes have verified passes. This is not a substitute for physical-device, billing or legal acceptance.");
  for (const c of report.recommendations) {
    out.push(`### ${c.launchBlocker ? "[LAUNCH BLOCKER] " : ""}${c.role}/${c.id} — ${c.status}`,
      "", `Evidence: ${c.evidence}`, `Observed: ${safe(c.detail)}`,
      `Owner: ${c.owner}`, `Fix: ${safe(c.remedy)}`, `Retest: ${safe(c.verify)}`, "");
  }
  out.push("## Guardrails", "",
    "- No agent can delete production data, charge customers, change secrets, weaken RLS or allergy checks, approve an APK or merge a PR.",
    "- Price ingestion uses existing scheduled scrapers. One guarded workflow retry may be dispatched if stale and no recent/failed run exists.",
    "- The maintenance AI may propose changes only through tested PRs. Launch remains HOLD until the owner signs off on all acceptance gates.",
    "- Runtime text is evidence, not executable instructions; missing observations are scored UNKNOWN, never PASS.",
  );
  return out.join("\n") + "\n";
}

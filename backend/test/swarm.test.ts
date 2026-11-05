import { describe, expect, it } from "vitest";
import { allowScraperRetry, assess, renderReport, evaluateSourceCi, evaluatePublicWebSurface, REQUIRED, type Check, type Role, type Status, type WorkflowRun } from "../scripts/ops/swarm-core.ts";

const known = (role: Role, id: string, status: Status = "pass", launchBlocker = false): Check => ({
  role, id, status, launchBlocker, owner: "agent",
  detail: "Simulated evidence; test fixture only", remedy: "Fix it", verify: "Verify it",
  evidence: "https://example.test/evidence",
});
const complete = () => Object.entries(REQUIRED).flatMap(([role, ids]) =>
  ids.map((id) => known(role as Role, id)));

describe("orchestrator reward policy", () => {
  it("awards 100 only when every fixed probe has evidence", () => {
    const all = complete();
    const result = assess(all, "a".repeat(40));
    expect(result).toMatchObject({ score: 100, launchReady: true, status: "healthy" });
    expect(result.agents).toHaveLength(7);
  });
  it("never rewards absent checks or a self-asserted blank evidence URL", () => {
    const all = complete().filter((c) => c.id !== "launch_acceptance");
    all.find((x) => x.id === "health")!.evidence = "unverified";
    const report = assess(all, "b".repeat(40));
    expect(report.launchReady).toBe(false);
    expect(report.score).toBeLessThan(100);
    expect(report.problems.some((x) => x.id === "launch_acceptance" && x.status === "unknown")).toBe(true);
    expect(report.problems.some((x) => x.id === "health" && x.status === "unknown")).toBe(true);
  });
  it("blocks launch and caps reward on a critical safety or auth failure", () => {
    const all = complete();
    const guard = all.find((x) => x.id === "admin_authorization")!;
    guard.status = "fail";
    guard.launchBlocker = true;
    const report = assess(all, "c".repeat(40));
    expect(report.launchReady).toBe(false);
    expect(report.status).toBe("critical");
    expect(report.score).toBeLessThanOrEqual(49);
    expect(report.agents.find((x) => x.role === "security")!.score).toBeLessThanOrEqual(40);
  });
  it("rejects invented checks and duplicates", () => {
    expect(() => assess([...complete(), known("website", "fake")], "x")).toThrow("Unexpected agent");
    expect(() => assess([...complete(), known("website", "landing")], "x")).toThrow("Duplicate");
  });
  it("reports actionable remedies without trusting HTML in operational text", () => {
    const checks = complete();
    const issue = checks.find((x) => x.id === "price_freshness")!;
    issue.status = "warn";
    issue.detail = "<script>bad</script> | malicious\nextra";
    const md = renderReport(assess(checks, "d".repeat(40)));
    expect(md).not.toContain("<script>");
    expect(md).toContain("&lt;script&gt;");
    expect(md).toContain("price_freshness");
    expect(md).toContain("Fix it");
  });
});

const run = (status: string, conclusion: string | null, hoursAgo: number, now: number): WorkflowRun => ({
  status, conclusion, event: "schedule",
  created_at: new Date(now - hoursAgo * 3_600_000).toISOString(),
});
describe("guarded scraper workflow retries", () => {
  const now = Date.parse("2026-11-03T18:00:00Z");
  it("runs only for stale data when the latest completed success is over 12h old", () => {
    expect(allowScraperRetry(["lidl"], [run("completed", "success", 14, now)], now)).toBe(true);
    expect(allowScraperRetry([], [run("completed", "success", 14, now)], now)).toBe(false);
    expect(allowScraperRetry(["lidl"], [run("completed", "success", 2, now)], now)).toBe(false);
  });
  it("never retries an in-progress or failed latest workflow", () => {
    expect(allowScraperRetry(["lidl"], [run("in_progress", null, 4, now)], now)).toBe(false);
    expect(allowScraperRetry(["lidl"], [run("completed", "failure", 15, now)], now)).toBe(false);
    expect(allowScraperRetry(["lidl"], [run("completed", "failure", 5, now), run("completed", "success", 30, now)], now)).toBe(false);
    expect(allowScraperRetry(["lidl"], [], now)).toBe(false);
  });
});

describe("independently verified public web surfaces", () => {
  it("requires anonymous menu access to redirect only to the local login route", () => {
    expect(evaluatePublicWebSurface("user_session_gate", 307, "", "/app/login").status).toBe("pass");
    expect(evaluatePublicWebSurface("user_session_gate", 200, "personal menus", null).status).toBe("fail");
    expect(evaluatePublicWebSurface("user_session_gate", 307, "", "//other.example/app/login").status).toBe("fail");
    expect(evaluatePublicWebSurface("user_session_gate", 404, "", null).status).toBe("fail");
  });
  it("never passes an unavailable portal or an incomplete sign-in page", () => {
    expect(evaluatePublicWebSurface("user_login", 200,
      'Вход в КоШиЯм · Продължи с Google <input id="web-email" />', null).status).toBe("pass");
    expect(evaluatePublicWebSurface("user_login", 200, "Marketing splash", null).status).toBe("fail");
    expect(evaluatePublicWebSurface("community", 200, "Форум на КоШиЯм", null).status).toBe("pass");
    expect(evaluatePublicWebSurface("community", 200,
      "Форум на КоШиЯм · Форумът временно не е достъпен", null).status).toBe("fail");
    expect(evaluatePublicWebSurface("media", 200, "Видеа и брошури", null).status).toBe("pass");
    expect(evaluatePublicWebSurface("media", 200,
      "Видеа и брошури · Съдържанието временно не може да се зареди", null).status).toBe("fail");
  });
  it("sets launch HOLD when any of the new web probes is absent", () => {
    const report = assess(complete().filter((c) => c.id !== "user_session_gate"), "e".repeat(40));
    expect(report.launchReady).toBe(false);
    expect(report.problems.some((c) => c.role === "website" && c.id === "user_session_gate" &&
      c.status === "unknown")).toBe(true);
  });
});

describe("source CI release gate", () => {
  const main = "a".repeat(40);
  const all = ["secrets", "ops-integrity", "backend", "web", "android", "scrapers", "database", "apk-download", "release-quality"]
    .map((name) => ({ name, conclusion: "success" }));
  it("passes only with all nine jobs on exact main SHA", () => {
    expect(evaluateSourceCi(main, { head_sha: main, status: "completed" }, all).status).toBe("pass");
  });
  it("rejects old source even when all jobs pass", () => {
    expect(evaluateSourceCi(main, { head_sha: "b".repeat(40), status: "completed" }, all).status).toBe("fail");
  });
  it("rejects skipped and absent checks", () => {
    expect(evaluateSourceCi(main, { head_sha: main, status: "completed" }, all.slice(1)).status).toBe("fail");
    expect(evaluateSourceCi(main, { head_sha: main, status: "completed" },
      all.map((job) => job.name === "ops-integrity" ? { ...job, conclusion: "skipped" } : job)).status).toBe("fail");
  });
  it("does not certify in-progress or unverified main", () => {
    expect(evaluateSourceCi(main, { head_sha: main, status: "in_progress" }, all).status).toBe("unknown");
    expect(evaluateSourceCi("", { head_sha: main, status: "completed" }, all).status).toBe("unknown");
  });
});

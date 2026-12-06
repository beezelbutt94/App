import { describe, expect, it } from "vitest";
import { allowScraperRetry, assess, legalPlaceholders, renderReport, evaluateSourceCi, REQUIRED, type Check, type Role, type Status, type WorkflowRun } from "../scripts/ops/swarm-core.ts";

const known = (role: Role, id: string, status: Status = "pass", launchBlocker = false): Check => ({
  role, id, status, launchBlocker, owner: "agent",
  detail: "Simulated evidence; test fixture only", remedy: "Fix it", verify: "Verify it",
  evidence: "https://example.test/evidence",
});
const complete = () => Object.entries(REQUIRED).flatMap(([role, ids]) =>
  ids.map((id) => known(role as Role, id)));

describe("orchestrator reward policy", () => {
  it("requires all independent public routes, even when homepage passes", () => {
    const withoutBlog = complete().filter(x => !(x.role === "website" && x.id === "blog"));
    const report = assess(withoutBlog, "a".repeat(40));
    expect(report.launchReady).toBe(false);
    expect(report.problems).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: "website", id: "blog", status: "unknown" }),
    ]));
  });
  it("never counts a public blog 404 as release ready", () => {
    const checks = complete();
    checks.find(x => x.role === "website" && x.id === "blog")!.status = "fail";
    const report = assess(checks, "b".repeat(40));
    expect(report.status).toBe("critical");
    expect(report.launchReady).toBe(false);
  });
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

describe("legal placeholder probe", () => {
  it("ignores brackets in the Next.js flight data and in ordinary text", () => {
    const html = '<html><body><p>Версия 1.2 · в сила от 1 декември 2026 [1]</p>' +
      '<script>self.__next_f.push([1,"[\\"TURBOPACK\\"]"]);self.__next_f.push([2,"[94553]",[]])</script></body></html>';
    expect(legalPlaceholders(html)).toEqual([]);
  });
  it("finds every unfilled placeholder in the visible text, Bulgarian and English", () => {
    const html = "<p>в сила от <strong>[ДАТА НА СТАРТИРАНЕ]</strong>, телефон <strong>[ТЕЛЕФОН]</strong></p>" +
      "<p>Effective <strong>[DATE OF LAUNCH]</strong>, <strong>[SUPPORT E-MAIL]</strong>, [SUPPORT E-MAIL]</p>" +
      "<script>x('[ИМЕЙЛ ЗА ПОДДРЪЖКА]')</script>";
    expect(legalPlaceholders(html)).toEqual(["[ДАТА НА СТАРТИРАНЕ]", "[ТЕЛЕФОН]", "[DATE OF LAUNCH]", "[SUPPORT E-MAIL]"]);
  });
});

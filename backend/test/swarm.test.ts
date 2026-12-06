import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allowScraperRetry, assess, renderReport, evaluateSourceCi, landingStatus, LEGAL_DRAFT_FIELDS, LEGAL_ROUTES, legalPlaceholders, legalStatus, REQUIRED, type Check, type Role, type Status, type WorkflowRun } from "../scripts/ops/swarm-core.ts";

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

describe("public page probes", () => {
  // Next.js inlines its page data as `self.__next_f.push([1,"…"])`, so live HTML always contains brackets.
  const nextData = '<script>self.__next_f.push([1,"0:[\\"$\\",\\"html\\"]"])</script>';

  it("passes the homepage when the brand is present, however long the page is", () => {
    const page = "<title>Седмично меню · КоШиЯм</title>" + "x".repeat(200_000);
    expect(landingStatus(200, page).status).toBe("pass");
  });
  it("fails the homepage on an error status or a page without the brand", () => {
    expect(landingStatus(500, "КоШиЯм").status).toBe("fail");
    expect(landingStatus(200, "<title>Vercel</title>")).toEqual({ status: "fail", detail: "Homepage HTTP 200; brand name missing" });
  });
  it("warns while the terms still contain draft placeholders", () => {
    const page = nextData + "<p>В сила от [ДАТА НА СТАРТИРАНЕ]. Пишете на [Имейл за поддръжка].</p>";
    expect(legalPlaceholders(page)).toEqual(["[ДАТА НА СТАРТИРАНЕ]", "[Имейл за поддръжка]"]);
    expect(legalStatus(200, page).status).toBe("warn");
  });
  it("passes completed terms even though the page contains other square brackets", () => {
    const page = nextData + '<p>Виж <a href="/privacy">[Политиката за поверителност]</a> и [квадратни скоби].</p>';
    expect(legalPlaceholders(page)).toEqual([]);
    expect(legalStatus(200, page).status).toBe("warn");
    expect(LEGAL_ROUTES).toHaveLength(8);
    for (const { id } of LEGAL_ROUTES) {
      const article = '<article data-legal-id="' + id + '" data-legal-status="approved">' + page + '</article>';
      expect(legalStatus(200, article, id).status).toBe("pass");
      expect(legalStatus(200, article, "wrong-page").status).toBe("warn");
      expect(legalStatus(200, article + "[PHONE]", id).status).toBe("warn");
      expect(legalStatus(200, article.replace("approved", "draft"), id).status).toBe("warn");
      expect(legalStatus(200, article + article, id).status).toBe("warn");
    }
  });
  it("fails when the terms page is unavailable", () => {
    expect(legalStatus(404, "").status).toBe("fail");
  });
  it("recognises exactly the placeholder fields the website flags", () => {
    const web = readFileSync(new URL("../../web/lib/legal.ts", import.meta.url), "utf8");
    const block = web.match(/const DRAFT_FIELDS = \[([\s\S]*?)\];/)?.[1] ?? "";
    const fields = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
    expect(fields).toEqual([...LEGAL_DRAFT_FIELDS]);
    for (const field of fields) expect(legalPlaceholders("[" + field + "]")).toEqual(["[" + field + "]"]);
    expect(legalPlaceholders("[NOT A DRAFT FIELD]")).toEqual([]);
  });
});

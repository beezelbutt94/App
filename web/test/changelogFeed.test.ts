import { describe, expect, it } from "vitest";
import pulls from "./fixtures/merged-pulls.json";
import { buildChangelog, loadChangelog, storyline, toChangePost } from "../lib/changelogFeed";

const SHA = "a".repeat(40);
const pr = (over: Record<string, unknown> = {}) => ({ number: 7, title: "feat(web): add brochures page (#7)", merged_at: "2026-11-10T21:30:00Z",
  merge_commit_sha: SHA, base: { ref: "main" }, user: { login: "owner" }, ...over });

describe("changelog bot: one post per merged change", () => {
  it("turns a merged pull request into a post with its commit as evidence", () => {
    expect(toChangePost(pr(), "2026-11-11T00:00:00Z")).toEqual({
      id: "pr-7", number: 7, kind: "feature", area: "Сайт", title: "Add brochures page",
      mergedAt: "2026-11-10T21:30:00.000Z", day: "2026-11-10",
      evidenceUrl: `https://github.com/beezelbutt94/App/commit/${SHA}`, state: "deployed",
    });
  });
  it("dates a post by the Sofia calendar day", () => {
    expect(toChangePost(pr({ merged_at: "2026-11-10T22:30:00Z" }), null)!.day).toBe("2026-11-11");
  });
  it("never calls a change deployed without proof that the running build contains it", () => {
    expect(toChangePost(pr(), null)!.state).toBe("merged");
    expect(toChangePost(pr(), "2026-11-10T21:29:59Z")!.state).toBe("merged");
    expect(toChangePost(pr(), "2026-11-10T21:30:00Z")!.state).toBe("deployed");
  });
  it.each([
    ["not merged", { merged_at: null }], ["another base branch", { base: { ref: "develop" } }],
    ["no merge commit", { merge_commit_sha: "abc" }], ["a bot's dependency bump", { user: { login: "dependabot[bot]" } }],
    ["docs", { title: "docs: consolidate checklists" }], ["tests", { title: "test(grocery): regression" }],
    ["CI", { title: "ci(db): prevent collisions" }], ["a release candidate", { title: "Release candidate: signed KoShiYam APK for 21e2ea5" }],
    ["an internal integration batch", { title: "Integrate eight reviewed KoShiYam PRs with one combined CI pass" }],
  ])("leaves out %s", (_name, over) => {
    expect(toChangePost(pr(over), "2026-12-01T00:00:00Z")).toBeNull();
  });
  it("announces a security fix without its details", () => {
    const post = toChangePost(pr({ title: "fix(security): suppress cookie and session tokens in operational error logs" }), null)!;
    expect(post.kind).toBe("security");
    expect(post.title).toBe("Подобрена защита на акаунтите и данните");
    expect(JSON.stringify(post)).not.toMatch(/cookie|token|log/i);
  });
  it("classifies titles without a conventional prefix", () => {
    expect(toChangePost(pr({ title: "Fix planner matching dish detergent as lemons" }), null)).toMatchObject({ kind: "fix", area: "Менюта" });
    expect(toChangePost(pr({ title: "Restore web menu generation, onboarding and shared Android account tools" }), null)!.kind).toBe("feature");
  });
  it("orders the storyline newest first and shows each change once", () => {
    const a = toChangePost(pr({ number: 1, merged_at: "2026-11-09T10:00:00Z" }), null)!;
    const b = toChangePost(pr({ number: 2, merged_at: "2026-11-10T09:00:00Z" }), null)!;
    const c = toChangePost(pr({ number: 3, merged_at: "2026-11-10T12:00:00Z" }), null)!;
    expect(storyline([a, b, c, b]).map((d) => [d.day, d.posts.map((p) => p.number)])).toEqual([["2026-11-10", [3, 2]], ["2026-11-09", [1]]]);
  });
  it("builds posts from the repository's real merged pull requests", () => {
    const { deployed, waiting } = buildChangelog(pulls, "2026-11-10T23:59:59Z");
    const all = [...deployed.flatMap((d) => d.posts), ...waiting];
    expect(all.length).toBeGreaterThanOrEqual(5);
    expect(all.map((p) => p.number)).toEqual(expect.arrayContaining([247, 246, 245, 238]));
    expect(all.some((p) => /release candidate|publish signed|^docs|^test|^ci/i.test(p.title))).toBe(false);
    expect(waiting.map((p) => p.number)).toContain(251); // merged on the 11th, after the deployed commit
    for (const post of all) expect(post.evidenceUrl).toMatch(/^https:\/\/github\.com\/beezelbutt94\/App\/commit\/[a-f0-9]{40}$/);
  });
});

describe("changelog bot: reading GitHub", () => {
  it("shows nothing rather than guessing when no token is configured", async () => {
    let called = false;
    const out = await loadChangelog({}, (async () => { called = true; return new Response("[]"); }) as typeof fetch);
    expect(out).toEqual({ configured: false, deployed: [], waiting: [] });
    expect(called).toBe(false);
  });
  it("marks changes deployed only in production built from main, using the built commit's date", async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push(url);
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t");
      return new Response(JSON.stringify(url.includes("/commits/") ? { commit: { committer: { date: "2026-11-10T23:59:59Z" } } } : pulls));
    }) as unknown as typeof fetch;
    const prod = await loadChangelog({ GITHUB_CHANGELOG_TOKEN: "t", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main", VERCEL_GIT_COMMIT_SHA: SHA }, fetcher);
    expect(prod.deployed.flatMap((d) => d.posts).length).toBeGreaterThan(0);
    expect(calls.some((u) => u.endsWith(`/commits/${SHA}`))).toBe(true);
    const preview = await loadChangelog({ GITHUB_CHANGELOG_TOKEN: "t", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature", VERCEL_GIT_COMMIT_SHA: SHA }, fetcher);
    expect(preview.deployed).toEqual([]);
    expect(preview.waiting.length).toBeGreaterThan(0);
  });
  it("returns an empty changelog when GitHub fails", async () => {
    const out = await loadChangelog({ GITHUB_CHANGELOG_TOKEN: "t" }, (async () => { throw new Error("down"); }) as unknown as typeof fetch);
    expect(out).toEqual({ configured: true, deployed: [], waiting: [] });
  });
});

import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

describe.each(["backend", "web"])("Vercel %s build decision", (project) => {
  const script = fileURLToPath(new URL(`../../${project}/scripts/ignore-unchanged-build.mjs`, import.meta.url));
  const otherProject = project === "backend" ? "web" : "backend";
  let root: string, initial: string, projectChanged: string, head: string;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const commit = () => {
    git("add", ".");
    git("-c", "user.name=Build test", "-c", "user.email=build-test@example.invalid", "commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  };
  const decision = (previous: string | undefined, cwd = join(root, project), rebuild = "") => {
    const env: NodeJS.ProcessEnv = { ...process.env, KOSHIYAM_REBUILD_SHA: rebuild };
    if (previous === undefined) delete env.VERCEL_GIT_PREVIOUS_SHA;
    else env.VERCEL_GIT_PREVIOUS_SHA = previous;
    return spawnSync(process.execPath, [script], { cwd, env, encoding: "utf8" });
  };

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "koshiyam-vercel-ignore-"));
    mkdirSync(join(root, project)); mkdirSync(join(root, otherProject));
    git("init", "-q");
    writeFileSync(join(root, project, "source.ts"), "initial"); initial = commit();
    writeFileSync(join(root, project, "source.ts"), "changed"); projectChanged = commit();
    writeFileSync(join(root, otherProject, "source.ts"), "other project only"); head = commit();
  });
  afterAll(() => {
    if (root && dirname(resolve(root)) === resolve(tmpdir()) && basename(root).startsWith("koshiyam-vercel-ignore-")) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("builds an unchanged commit when explicitly redeployed for environment changes", () => {
    expect(decision(head).status).toBe(1);
  });
  it("skips a new commit that only changes another project", () => {
    expect(decision(projectChanged).status).toBe(0);
  });
  it("rebuilds only the selected revision after an environment change", () => {
    expect(decision(projectChanged, undefined, head).status).toBe(1);
    for (const stale of [projectChanged, head.slice(0, 7), "1"]) {
      expect(decision(projectChanged, undefined, stale).status).toBe(0);
    }
  });
  it("builds when project files changed since the last deployment", () => {
    expect(decision(initial).status).toBe(1);
  });
  it.each([undefined, "", "not-a-known-commit"])("builds when the previous deployment cannot be compared (%s)", (previous) => {
    // HEAD changes another project, but an earlier project commit may not be deployed.
    expect(decision(previous).status).toBe(1);
  });
  it("builds when Git history cannot be read", () => {
    expect(decision(head, tmpdir()).status).toBe(1);
  });
});

import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../scripts/ignore-unchanged-build.mjs", import.meta.url));
let root: string, initial: string, backendChanged: string, head: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const commit = () => {
  git("add", ".");
  git("-c", "user.name=Build test", "-c", "user.email=build-test@example.invalid", "commit", "-qm", "fixture");
  return git("rev-parse", "HEAD");
};
const decision = (previous: string, cwd = join(root, "backend")) => spawnSync(process.execPath, [script], {
  cwd, env: { ...process.env, VERCEL_GIT_PREVIOUS_SHA: previous }, encoding: "utf8",
});

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "koshiyam-vercel-ignore-"));
  mkdirSync(join(root, "backend")); mkdirSync(join(root, "web"));
  git("init", "-q");
  writeFileSync(join(root, "backend", "api.ts"), "initial"); initial = commit();
  writeFileSync(join(root, "backend", "api.ts"), "changed"); backendChanged = commit();
  writeFileSync(join(root, "web", "page.ts"), "web only"); head = commit();
});
afterAll(() => {
  if (root && dirname(resolve(root)) === resolve(tmpdir()) && basename(root).startsWith("koshiyam-vercel-ignore-")) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("Vercel backend build decision", () => {
  it("builds an unchanged commit when explicitly redeployed for environment changes", () => {
    expect(decision(head).status).toBe(1);
  });
  it("skips a new commit that only changes the web project", () => {
    expect(decision(backendChanged).status).toBe(0);
  });
  it("builds when backend files changed since the last deployment", () => {
    expect(decision(initial).status).toBe(1);
  });
  it("uses the parent commit when the previous SHA is missing or unavailable", () => {
    expect(decision("").status).toBe(0);
    expect(decision("not-a-known-commit").status).toBe(0);
  });
  it("builds when Git history cannot be read", () => {
    expect(decision(head, tmpdir()).status).toBe(1);
  });
});

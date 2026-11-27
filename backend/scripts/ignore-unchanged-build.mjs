import { spawnSync } from "node:child_process";

// Vercel: exit 0 skips the build; exit 1 builds it. An explicit redeploy
// must pick up environment changes even when the source commit is unchanged.
const git = (...args) => spawnSync("git", args, { encoding: "utf8" });
const head = git("rev-parse", "HEAD");
if (head.status !== 0) process.exit(1);
const previous = process.env.VERCEL_GIT_PREVIOUS_SHA;
if (previous === head.stdout.trim()) process.exit(1);

let base = previous;
if (!base || git("cat-file", "-e", `${base}^{commit}`).status !== 0) base = "HEAD^";
if (git("cat-file", "-e", `${base}^{commit}`).status !== 0) process.exit(1);
const diff = git("diff", "--quiet", base, "HEAD", "--", ".");
process.exit(diff.status === 0 ? 0 : 1);

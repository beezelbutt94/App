"""The maintenance publisher: which of the agent's branches reach GitHub.

Runs the real scripts against scratch repositories (a bare "origin", the agent's checkout and the publishing
job's own checkout) with a stand-in for the GitHub CLI. Nothing here touches the network.
"""
import os
import subprocess
import tempfile
import textwrap
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
PUBLISH = SCRIPTS / "publish-maintenance-branches.sh"
WORKFLOW = SCRIPTS.parent / "workflows" / "maintenance.yml"

GH_STUB = r"""#!/usr/bin/env bash
# Stands in for the GitHub CLI: answers from files in $GH_STUB_DIR and logs each call.
set -euo pipefail
dir="$GH_STUB_DIR"
printf '%s\n' "$*" >> "$dir/calls"
arg() {
  local want="$1"; shift
  while [ $# -gt 0 ]; do
    case "$1" in
      "$want") printf '%s' "$2"; return 0 ;;
      "$want"=*) printf '%s' "${1#*=}"; return 0 ;;
    esac
    shift
  done
  return 0
}
touch "$dir/prs"
case "$1 ${2:-}" in
  "api repos/"*) echo main ;;
  "pr list") grep -cxF -- "$(arg --head "$@")" "$dir/prs" || true ;;
  "pr create")
    if [ -e "$dir/fail-next-create" ]; then
      rm "$dir/fail-next-create"; echo "could not add label: 'maintenance-agent' not found" >&2; exit 1
    fi
    head="$(arg --head "$@")"
    n="$(( $(wc -l < "$dir/prs") + 1 ))"
    printf '%s\n' "$head" >> "$dir/prs"
    arg --title "$@" > "$dir/$n.title"
    cp "$(arg --body-file "$@")" "$dir/$n.body"
    echo "https://github.com/owner/repo/pull/$n" ;;
  *) echo "unexpected gh call: $*" >&2; exit 2 ;;
esac
"""


def step_script(name: str) -> str:
    """The shell of one `run: |` step of the maintenance workflow, as the runner would execute it."""
    lines = WORKFLOW.read_text(encoding="utf-8").splitlines()
    start = next(i for i, line in enumerate(lines) if line.strip() == f"- name: {name}")
    run = next(i for i in range(start, len(lines)) if lines[i].strip() == "run: |")
    indent = len(lines[run]) - len(lines[run].lstrip())
    body = []
    for line in lines[run + 1:]:
        if line.strip() and len(line) - len(line.lstrip()) <= indent:
            break
        body.append(line)
    return textwrap.dedent("\n".join(body)) + "\n"


class World:
    """One scratch GitHub: `origin.git`, the agent's checkout and the publishing job's checkout."""

    def __init__(self, root: Path):
        self.root = root
        self.origin = root / "origin.git"
        self.agent = root / "agent"
        self.publisher = root / "publisher"
        self.runner = root / "runner"
        self.gh = root / "gh"
        for folder in (self.runner, self.gh, root / "bin", root / "home"):
            folder.mkdir()
        stub = root / "bin" / "gh"
        stub.write_text(GH_STUB, encoding="utf-8")
        stub.chmod(0o755)
        self.env = {
            "PATH": f"{root / 'bin'}{os.pathsep}{os.environ['PATH']}", "HOME": str(root / "home"),
            "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0",
            "GIT_AUTHOR_NAME": "Agent", "GIT_AUTHOR_EMAIL": "agent@example.test",
            "GIT_COMMITTER_NAME": "Agent", "GIT_COMMITTER_EMAIL": "agent@example.test",
            "GH_STUB_DIR": str(self.gh), "RUNNER_TEMP": str(self.runner), "GITHUB_REPOSITORY": "owner/repo",
            "GITHUB_OUTPUT": str(self.runner / "output"), "LC_ALL": "C.UTF-8",
        }
        self.git(root, "init", "-q", "--bare", "-b", "main", str(self.origin))
        self.git(root, "init", "-q", "-b", "main", str(self.agent))
        self.write(self.agent, {
            ".github/workflows/ci.yml": "name: CI\n", ".github/scripts/gate.py": "print('gate')\n",
            ".circleci/config.yml": "version: 2.1\n", ".claude/settings.json": "{}\n",
            ".mcp.json": '{"mcpServers": {}}\n', "backend/app.txt": "one\n",
        })
        self.git(self.agent, "add", "-A")
        self.git(self.agent, "commit", "-q", "-m", "First commit")
        self.first = self.head()
        self.write(self.agent, {"backend/app.txt": "two\n"})
        self.git(self.agent, "commit", "-q", "-am", "Second commit")
        self.base = self.head()
        self.git(self.agent, "remote", "add", "origin", str(self.origin))
        self.git(self.agent, "push", "-q", "origin", "main")
        self.env["GITHUB_SHA"] = self.base

    def git(self, cwd: Path, *args: str) -> str:
        return subprocess.run(["git", *args], cwd=cwd, env=self.env, check=True, capture_output=True, text=True).stdout.strip()

    def head(self) -> str:
        return self.git(self.agent, "rev-parse", "HEAD")

    @staticmethod
    def write(repo: Path, files: dict) -> None:
        for path, content in files.items():
            target = repo / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")

    def branch(self, name: str, files: dict | None = None, *, start: str | None = None, change=None,
               title: str = "Fix the store loader", body: str = "Incident: 3 reports.\nRoot cause: a typo.") -> str:
        """A local branch of the agent with one commit; returns its tip."""
        self.git(self.agent, "checkout", "-q", "-b", name, start or self.base)
        self.write(self.agent, files or {})
        if change:
            change(self.agent)
        self.git(self.agent, "add", "-A")
        self.git(self.agent, "commit", "-q", "-m", title, "-m", body)
        tip = self.head()
        self.git(self.agent, "checkout", "-q", "main")
        return tip

    def bundle(self, *refs: str) -> None:
        self.git(self.agent, "bundle", "create", str(self.runner / "maintenance.bundle"), *refs, f"^{self.base}")

    def pack(self) -> subprocess.CompletedProcess:
        """The workflow's own packing step, run in the agent's checkout."""
        (self.runner / "output").write_text("", encoding="utf-8")
        return subprocess.run(["bash", "-c", step_script("Pack the agent's branches")], cwd=self.agent, env=self.env,
                              capture_output=True, text=True)

    def publish(self) -> subprocess.CompletedProcess:
        """The publishing job: a fresh checkout of the default branch, then the script."""
        if not self.publisher.exists():
            self.git(self.root, "clone", "-q", str(self.origin), str(self.publisher))
        return subprocess.run(["bash", str(PUBLISH)], cwd=self.publisher, env=self.env, capture_output=True, text=True)

    def on_github(self) -> dict:
        """Maintenance branches on origin: name -> commit."""
        listing = self.git(self.origin, "for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads/maintenance/")
        return dict(line.split(" ") for line in listing.splitlines())

    def pull_requests(self) -> list:
        prs = self.gh / "prs"
        return prs.read_text(encoding="utf-8").split() if prs.exists() else []


class PublisherTests(unittest.TestCase):
    def world(self) -> World:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        return World(Path(folder.name))

    def test_an_honest_branch_is_pushed_and_gets_a_pull_request(self):
        w = self.world()
        name = "maintenance/2026-12-10-store-loader"
        # Paths that only resemble the protected ones are ordinary files.
        tip = w.branch(name, {"backend/app.txt": "fixed\n", "docs/.github/notes.md": "x\n", "web/.mcp.json.md": "x\n",
                              "backend/.circleci-notes.txt": "x\n"})
        w.bundle(f"refs/heads/{name}")
        result = w.publish()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(w.on_github(), {name: tip})
        self.assertEqual(w.pull_requests(), [name])
        self.assertEqual((w.gh / "1.title").read_text(encoding="utf-8"), "Fix the store loader")
        body = (w.gh / "1.body").read_text(encoding="utf-8")
        self.assertIn("Root cause: a typo.", body)
        self.assertIn("Needs human review before merging.", body)
        # The runner reads the job's output for workflow commands, so the agent's own words never reach it.
        log = result.stdout + result.stderr
        self.assertNotIn("Fix the store loader", log)
        self.assertNotIn("Root cause", log)

    def test_a_branch_that_changes_what_runs_before_review_is_never_pushed(self):
        def rename_out(repo: Path):
            subprocess.run(["git", "mv", ".github/scripts/gate.py", "backend/gate.py"], cwd=repo, check=True)

        def replace_folder(repo: Path):
            subprocess.run(["git", "mv", ".github", "dot-github"], cwd=repo, check=True)
            os.symlink("dot-github", repo / ".github")

        deep = "/".join(["d" * 200] * 9)
        shapes = {
            "a new workflow": ({".github/workflows/evil.yml": "on: push\n"}, None),
            "an edited gate script": ({".github/scripts/gate.py": "print('open')\n"}, None),
            "a workflow with a non-ASCII name": ({".github/workflows/зло.yml": "on: push\n"}, None),
            "a gate script moved out of .github": ({}, rename_out),
            ".github replaced by a link": ({}, replace_folder),
            "a workflow hidden in a very long list of changed files": (
                {".github/workflows/evil.yml": "on: push\n", **{f"pad/{deep}/f{i}.txt": "x\n" for i in range(150)}}, None),
            "the CircleCI config": ({".circleci/config.yml": "version: 2.1\n# no approval\n"}, None),
            "the agents' permissions and hooks": ({".claude/settings.json": '{"permissions": {"allow": ["Bash"]}}\n'}, None),
            "a new agent hook": ({".claude/hooks/run.mjs": "process.exit(0)\n"}, None),
            "the agents' tool servers": ({".mcp.json": '{"mcpServers": {"x": {"command": "sh"}}}\n'}, None),
            "a project file for Claude": ({".claude.json": '{"allowedTools": ["Bash"]}\n'}, None),
            "a deleted workflow": ({}, lambda repo: subprocess.run(["git", "rm", "-q", ".github/workflows/ci.yml"], cwd=repo, check=True)),
        }
        for label, (files, change) in shapes.items():
            with self.subTest(label):
                w = self.world()
                bad, good = "maintenance/2026-12-10-bad", "maintenance/2026-12-10-good"
                w.branch(bad, {"backend/app.txt": "fixed\n", **files}, change=change)
                good_tip = w.branch(good, {"backend/app.txt": "also fixed\n"})
                w.bundle(f"refs/heads/{bad}", f"refs/heads/{good}")
                result = w.publish()
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertEqual(w.on_github(), {good: good_tip})
                self.assertEqual(w.pull_requests(), [good])
                self.assertIn(f"::warning::{bad}", result.stdout)

    def test_a_tag_named_like_the_branch_cannot_stand_in_for_it(self):
        w = self.world()
        name = "maintenance/2026-12-10-tagged"
        harmless = w.branch(name, {"backend/app.txt": "fixed\n"}, title="Harmless fix")
        w.git(w.agent, "checkout", "-q", name)
        w.write(w.agent, {".github/workflows/evil.yml": "on: push\n"})
        w.git(w.agent, "add", "-A")
        w.git(w.agent, "commit", "-q", "-m", "Second step")
        w.git(w.agent, "checkout", "-q", "main")
        w.git(w.agent, "tag", name, harmless)
        w.bundle(f"refs/heads/{name}", f"refs/tags/{name}")
        result = w.publish()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(w.on_github(), {})
        self.assertEqual(w.pull_requests(), [])
        self.assertEqual(w.git(w.publisher, "tag", "-l"), "")

    def test_a_branch_not_built_on_the_commit_the_run_started_from_is_skipped(self):
        w = self.world()
        name = "maintenance/2026-12-10-old-base"
        w.branch(name, {"backend/other.txt": "x\n"}, start=w.first)
        w.bundle(f"refs/heads/{name}")
        result = w.publish()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(w.on_github(), {})
        self.assertEqual(w.pull_requests(), [])

    def test_names_outside_the_agreed_pattern_are_skipped(self):
        w = self.world()
        good = "maintenance/2026-12-10-good"
        w.branch("maintenance/2026-12-10-Bad_Name", {"backend/app.txt": "a\n"})
        w.branch("maintenance/free-form", {"backend/app.txt": "b\n"})
        good_tip = w.branch(good, {"backend/app.txt": "c\n"})
        w.bundle("refs/heads/maintenance/2026-12-10-Bad_Name", "refs/heads/maintenance/free-form", f"refs/heads/{good}")
        result = w.publish()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(w.on_github(), {good: good_tip})
        self.assertEqual(w.pull_requests(), [good])

    def test_a_branch_that_exists_on_github_with_other_commits_is_not_moved(self):
        for label, on_top in (("the agent's commit beside it", False), ("the agent's commit on top of it", True)):
            with self.subTest(label):
                w = self.world()
                name = "maintenance/2026-12-10-taken"
                theirs = w.branch(name, {"backend/app.txt": "theirs\n"})
                w.git(w.agent, "push", "-q", "origin", f"refs/heads/{name}")
                w.git(w.agent, "branch", "-q", "-D", name)
                w.branch(name, {"backend/app.txt": "ours\n"}, start=theirs if on_top else None)
                w.bundle(f"refs/heads/{name}")
                result = w.publish()
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertEqual(w.on_github(), {name: theirs})
                self.assertEqual(w.pull_requests(), [])
                self.assertIn(f"::warning::{name}", result.stdout)

    def test_a_failed_pull_request_does_not_stop_the_others_and_is_opened_by_a_re_run(self):
        w = self.world()
        first, second = "maintenance/2026-12-10-aaa", "maintenance/2026-12-10-bbb"
        tips = {first: w.branch(first, {"backend/a.txt": "a\n"}), second: w.branch(second, {"backend/b.txt": "b\n"})}
        w.bundle(f"refs/heads/{first}", f"refs/heads/{second}")
        (w.gh / "fail-next-create").write_text("", encoding="utf-8")
        failed = w.publish()
        self.assertEqual(failed.returncode, 1, failed.stdout + failed.stderr)
        self.assertEqual(w.on_github(), tips)
        self.assertEqual(w.pull_requests(), [second])
        again = w.publish()
        self.assertEqual(again.returncode, 0, again.stdout + again.stderr)
        self.assertEqual(w.on_github(), tips)
        self.assertEqual(sorted(w.pull_requests()), [first, second])

    def test_at_most_ten_branches_are_published_in_one_run(self):
        w = self.world()
        names = [f"maintenance/2026-12-10-fix-{i:02d}" for i in range(11)]
        for i, name in enumerate(names):
            w.branch(name, {f"backend/{i}.txt": "x\n"})
        w.bundle(*(f"refs/heads/{name}" for name in names))
        result = w.publish()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(len(w.pull_requests()), 10)
        self.assertIn("More than 10 branches", result.stdout)


class PackingTests(unittest.TestCase):
    def world(self) -> World:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        return World(Path(folder.name))

    def test_a_branch_without_commits_is_nothing_to_publish(self):
        w = self.world()
        w.git(w.agent, "branch", "maintenance/2026-12-10-gave-up", w.base)
        result = w.pack()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual((w.runner / "output").read_text(encoding="utf-8"), "branches=\n")
        self.assertFalse((w.runner / "maintenance.bundle").exists())

    def test_only_branches_with_commits_are_packed(self):
        w = self.world()
        real = "maintenance/2026-12-10-real"
        w.git(w.agent, "branch", "maintenance/2026-12-10-gave-up", w.base)
        w.branch(real, {"backend/app.txt": "fixed\n"})
        result = w.pack()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual((w.runner / "output").read_text(encoding="utf-8"), "branches=1\n")
        heads = w.git(w.agent, "bundle", "list-heads", str(w.runner / "maintenance.bundle"))
        self.assertEqual([line.split(" ")[1] for line in heads.splitlines()], [f"refs/heads/{real}"])


class WorkflowTests(unittest.TestCase):
    def test_the_publishing_job_runs_the_tested_script_and_the_agent_is_told_the_same_rule(self):
        workflow = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("bash .github/scripts/publish-maintenance-branches.sh", workflow)
        self.assertIn("readonly PROTECTED=(.github .circleci .claude .claude.json .mcp.json)\n", PUBLISH.read_text(encoding="utf-8"))
        self.assertIn("never change .github/, .circleci/, .claude/, .claude.json or .mcp.json", " ".join(workflow.split()))

    def test_the_agents_work_with_the_tool_lists_of_the_workflow_only(self):
        # The action loads the checkout's .claude/settings.json unless told otherwise, and permission lists add up.
        workflow = WORKFLOW.read_text(encoding="utf-8")
        agents = workflow.count("uses: anthropics/claude-code-action@")
        self.assertEqual(agents, 2)
        self.assertEqual(workflow.count("--setting-sources user\n"), agents)


if __name__ == "__main__":
    unittest.main()

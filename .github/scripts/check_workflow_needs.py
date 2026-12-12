#!/usr/bin/env python3
"""Fails when a workflow job would be skipped with nobody noticing.

GitHub skips a job when any job up its `needs` chain was skipped, unless the job's own `if` calls a status function
(always(), cancelled() or failure()). So a job in the middle that carries on after a skipped job hides that skip from
the jobs after it: they are skipped although every job they list in `needs` succeeded, and the run stays green.
That is how the signed APK publication job was off on main from 14 November 2026: android-scope is skipped on a push,
android and release-quality carry on with `!cancelled()`, and publish-apk had no status function.

Two checks:
  1. no job in any workflow has that shape;
  2. the publication job still needs the nine jobs main requires, and its condition still says "not cancelled, a push
     to main, and every one of them succeeded", so signing credentials cannot reach anything else.

The condition has to name each job it needs. In a job's `if`, `needs.*.result` also holds the results of the jobs
further up the chain, so `!contains(needs.*.result, 'skipped')` is false for exactly the job this is about. Seen on
GitHub's runner on 12 December 2026 (run 48985618315 of the temporary proof workflow in pull request #340): with both
needed jobs successful and a skipped job two levels up, the wildcard form was skipped and the named form ran.

The runner has no YAML library, so this reads the two job keys it needs (`needs`, `if`) with a small parser that
refuses anything it does not understand.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = ROOT / ".github" / "workflows"

# A job whose `if` calls one of these is evaluated even when a job it needs was skipped or failed.
CARRIES_ON = re.compile(r"(?<![\w.])(?:always|cancelled|failure)\s*\(\s*\)")

PUBLICATION_WORKFLOW = "ci.yml"
PUBLICATION_JOB = "publish-apk"
# The nine checks the `exact-main` ruleset requires; the publication job waits for the same nine.
PUBLICATION_NEEDS = ("secrets", "ops-integrity", "backend", "web", "scrapers", "database", "android", "apk-download",
                     "release-quality")
PUBLICATION_TERMS = ("!cancelled()", "github.event_name == 'push'", "github.ref == 'refs/heads/main'") + tuple(
    f"needs.{job}.result == 'success'" for job in PUBLICATION_NEEDS)


class WorkflowSyntax(ValueError):
    """The workflow uses a form this reader does not support; fail instead of guessing."""


def _indent(line):
    return len(line) - len(line.lstrip(" "))


def _blank(line):
    stripped = line.strip()
    return not stripped or stripped.startswith("#")


def _without_comment(value):
    """Drops a trailing ` # comment` that is outside quotes."""
    quote = None
    for position, char in enumerate(value):
        if quote:
            if char == quote:
                quote = None
        elif char in "'\"":
            quote = char
        elif char == "#" and (position == 0 or value[position - 1] in " \t"):
            return value[:position].rstrip()
    return value.rstrip()


def _unquote(value):
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        return value[1:-1]
    return value


def _nested(lines, index, key_indent):
    """The lines after `index` that belong to the key at `key_indent`, and the index of the first line that does not."""
    taken = []
    index += 1
    while index < len(lines):
        line = lines[index]
        if line.strip() and _indent(line) <= key_indent:
            break
        taken.append(line)
        index += 1
    return taken, index


def _needs(value, nested, where):
    value = _without_comment(value)
    if value.startswith("["):
        flow = " ".join([value] + [_without_comment(line.strip()) for line in nested if not _blank(line)])
        if not flow.endswith("]") or flow.count("[") != 1 or flow.count("]") != 1:
            raise WorkflowSyntax(f"{where}: unsupported `needs` list")
        return [_unquote(item) for item in flow[1:-1].split(",") if item.strip()]
    if value:
        if any(not _blank(line) for line in nested):
            raise WorkflowSyntax(f"{where}: unsupported `needs` value")
        return [_unquote(value)]
    items = []
    for line in nested:
        if _blank(line):
            continue
        entry = _without_comment(line.strip())
        if not entry.startswith("- "):
            raise WorkflowSyntax(f"{where}: unsupported `needs` entry {entry!r}")
        items.append(_unquote(entry[2:]))
    return items


def _condition(value, nested):
    value = value.strip()
    if re.fullmatch(r"[>|][+-]?", value):  # block scalar: the expression is on the lines below
        parts = []
    else:
        parts = [_unquote(_without_comment(value))]
    parts += [line.strip() for line in nested if line.strip()]
    return " ".join(part for part in parts if part)


def parse_jobs(text, name="workflow"):
    """{job id: {"needs": [...], "if": "..."}} for one workflow file."""
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if re.fullmatch(r"jobs:\s*(#.*)?", line)), None)
    if start is None:
        raise WorkflowSyntax(f"{name}: no top-level `jobs:`")
    jobs = {}
    job_indent = key_indent = current = None
    index = start + 1
    while index < len(lines):
        line = lines[index]
        if _blank(line):
            index += 1
            continue
        if "\t" in line[:_indent(line) + 1]:
            raise WorkflowSyntax(f"{name}:{index + 1}: tab in indentation")
        indent = _indent(line)
        if indent == 0:
            break
        if job_indent is None:
            job_indent = indent
        if indent < job_indent:
            raise WorkflowSyntax(f"{name}:{index + 1}: unexpected indentation")
        if indent == job_indent:
            match = re.fullmatch(r"([A-Za-z_][\w-]*):\s*(#.*)?", line.strip())
            if not match or match.group(1) in jobs:
                raise WorkflowSyntax(f"{name}:{index + 1}: unsupported job line {line.strip()!r}")
            current = jobs[match.group(1)] = {"needs": [], "if": ""}
            key_indent = None
            index += 1
            continue
        if key_indent is None:
            key_indent = indent
        if indent == key_indent:
            match = re.match(r"(needs|if):(?:\s+(.*))?$", line.strip())
            if match:
                nested, index = _nested(lines, index, key_indent)
                where = f"{name}:{index}"
                if match.group(1) == "needs":
                    current["needs"] = _needs(match.group(2) or "", nested, where)
                else:
                    current["if"] = _condition(match.group(2) or "", nested)
                continue
        index += 1
    if not jobs:
        raise WorkflowSyntax(f"{name}: no jobs found")
    return jobs


def silent_skips(jobs, name="workflow"):
    """[(job, carrier, skippable)]: `job` has no status function, `carrier` up its chain carries on after a skipped
    job, and `skippable` above the carrier is conditional. When `skippable` is skipped, `job` is skipped too."""
    for job, spec in jobs.items():
        for needed in spec["needs"]:
            if needed not in jobs:
                raise WorkflowSyntax(f"{name}: {job} needs unknown job {needed}")
    carries_on = {job: bool(CARRIES_ON.search(spec["if"])) for job, spec in jobs.items()}
    findings = []
    for job, spec in jobs.items():
        if carries_on[job]:
            continue
        seen = set()
        stack = [(needed, None) for needed in spec["needs"]]
        while stack:
            current, carrier = stack.pop()
            if (current, carrier) in seen:
                continue
            seen.add((current, carrier))
            if carrier and jobs[current]["if"].strip():
                findings.append((job, carrier, current))
            above = carrier or (current if carries_on[current] else None)
            stack.extend((needed, above) for needed in jobs[current]["needs"])
    return sorted(set(findings))


def publication_errors(jobs):
    """What is wrong with the job that receives the signing credentials; empty when it is as intended."""
    if PUBLICATION_JOB not in jobs:
        return [f"{PUBLICATION_JOB}: job not found"]
    spec = jobs[PUBLICATION_JOB]
    errors = []
    if sorted(spec["needs"]) != sorted(PUBLICATION_NEEDS):
        errors.append(f"{PUBLICATION_JOB}: needs {sorted(spec['needs'])}, expected {sorted(PUBLICATION_NEEDS)}")
    condition = " ".join(spec["if"].split())
    for term in PUBLICATION_TERMS:
        if term not in condition:
            errors.append(f"{PUBLICATION_JOB}: condition lacks {term}")
    if "||" in condition or "always()" in condition:
        errors.append(f"{PUBLICATION_JOB}: condition must not offer an alternative (`||`) or use always()")
    if "needs.*" in condition:
        errors.append(f"{PUBLICATION_JOB}: name each needed job; needs.* also holds the jobs further up the chain")
    return errors


def check(directory=WORKFLOWS):
    problems = []
    files = sorted(path for path in directory.iterdir() if path.suffix in (".yml", ".yaml"))
    if not files:
        return [f"{directory}: no workflow files"]
    for path in files:
        try:
            jobs = parse_jobs(path.read_text(encoding="utf-8"), path.name)
            for job, carrier, skippable in silent_skips(jobs, path.name):
                problems.append(
                    f"{path.name}: {job} is skipped whenever {skippable} is skipped, although {carrier} carries on. "
                    f"Give {job} a condition with !cancelled() that names the result of each job it needs.")
            if path.name == PUBLICATION_WORKFLOW:
                problems += [f"{path.name}: {error}" for error in publication_errors(jobs)]
        except WorkflowSyntax as error:
            problems.append(str(error))
    if not (directory / PUBLICATION_WORKFLOW).is_file():
        problems.append(f"{directory}: {PUBLICATION_WORKFLOW} not found")
    return problems


def main():
    problems = check()
    for problem in problems:
        print(f"::error::{problem}")
    if problems:
        return 1
    print("workflow needs: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())

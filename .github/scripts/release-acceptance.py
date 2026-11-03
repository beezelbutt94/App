"""Fail closed before accepting a changed public APK. Never signs or publishes files."""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import urllib.request

GATES = (
    "automated_tests", "release_build", "install_and_upgrade", "authentication",
    "onboarding", "menus_and_safety", "shopping_and_offline", "billing",
    "privacy_and_deletion", "security", "data_and_operations", "delivery_and_legal",
    "pilot_approval",
)
JOBS = {"backend", "web", "android", "database", "scrapers", "secrets", "apk-download", "release-quality"}
PUBLISHED = {"web/public/download/koshiyam.apk", "web/public/download/koshiyam.json", "web/lib/download.ts"}


def require(value, message):
    if not value:
        raise ValueError(message)


def timestamp(value, now):
    require(isinstance(value, str), "A dated evidence record is required")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError("Evidence timestamp must be ISO 8601") from error
    require(parsed.tzinfo is not None, "Evidence timestamps need an explicit timezone")
    require(now - timedelta(hours=72) <= parsed <= now + timedelta(minutes=5), "Evidence must be current (within 72 hours), not future dated")
    return parsed


def check_acceptance(record, metadata, digest, now=None):
    now = now or datetime.now(timezone.utc)
    require(record.get("schemaVersion") == 1, "Unsupported acceptance schema")
    require(record.get("status") == "approved", "Release has not been approved")
    candidate = record.get("candidate") or {}
    for field in ("sourceCommit", "sha256", "versionCode", "versionName", "certificateSha256", "sourceRun"):
        require(candidate.get(field) is not None and candidate.get(field) == metadata.get(field), "Acceptance does not match APK metadata: " + field)
    require(re.fullmatch(r"[a-f0-9]{40}", candidate["sourceCommit"]) is not None, "Invalid source commit")
    require(digest == candidate["sha256"], "Acceptance is for different APK bytes")
    require(re.fullmatch(r"https://github.com/beezelbutt94/App/actions/runs/\d+", candidate["sourceRun"]) is not None, "Invalid source CI run")
    gates = record.get("gates", [])
    require(isinstance(gates, list) and len(gates) == len(GATES), "Every required acceptance gate must be present exactly once")
    require({g.get("id") for g in gates} == set(GATES), "Missing, duplicate, or unknown acceptance gate")
    dates = []
    for gate in gates:
        name = gate["id"]
        require(gate.get("status") == "passed", name + " has not passed; pending/blocked/skipped are not accepted")
        reviewer = gate.get("testedBy", "")
        require(isinstance(reviewer, str) and len(reviewer.strip()) >= 2 and reviewer.lower() not in {"todo", "pending", "unknown"}, name + " needs an accountable tester")
        evidence = gate.get("evidence")
        require(isinstance(evidence, list) and evidence and all(isinstance(e, str) and e.startswith(("https://", "artifact://")) and len(e) > 12 for e in evidence), name + " needs reviewable evidence links")
        dates.append(timestamp(gate.get("testedAt"), now))
    approval = record.get("approval") or {}
    require(isinstance(approval.get("approvedBy"), str) and len(approval["approvedBy"].strip()) >= 2, "Named release approval is required")
    require(timestamp(approval.get("approvedAt"), now) >= max(dates), "Approval must follow all acceptance tests")
    return {"accepted": True, "sourceCommit": candidate["sourceCommit"], "sha256": digest, "gatesPassed": len(GATES)}


def verify_source(source):
    changed = subprocess.check_output(["git", "diff", "--name-only", source, "HEAD"], text=True).splitlines()
    unexpected = [p for p in changed if p not in PUBLISHED and not (p.startswith("docs/") and p.endswith((".md", "acceptance.json")))]
    require(not unexpected, "Code changed after the candidate was built; rebuild and retest: " + ", ".join(unexpected))


def github(path):
    token = os.environ.get("GH_TOKEN")
    require(bool(token), "GH_TOKEN with read-only Actions access is required to verify CI evidence")
    request = urllib.request.Request("https://api.github.com/repos/beezelbutt94/App/" + path,
        headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def verify_ci(metadata):
    run_id = metadata["sourceRun"].rsplit("/", 1)[1]
    run = github("actions/runs/" + run_id)
    require(run.get("head_sha") == metadata["sourceCommit"] and run.get("event") == "push" and run.get("head_branch") == "main", "CI evidence must belong to this exact main source")
    jobs = github("actions/runs/" + run_id + "/jobs?per_page=100").get("jobs", [])
    require(JOBS <= {j["name"] for j in jobs if j.get("conclusion") == "success"}, "Source CI is missing a required successful test job")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--record", type=Path, default=Path("docs/release/acceptance.json"))
    parser.add_argument("--metadata", type=Path, default=Path("web/public/download/koshiyam.json"))
    parser.add_argument("--apk", type=Path, default=Path("web/public/download/koshiyam.apk"))
    parser.add_argument("--verify-ci", action="store_true")
    parser.add_argument("--verify-source", action="store_true")
    args = parser.parse_args()
    record = json.loads(args.record.read_text(encoding="utf-8"))
    metadata = json.loads(args.metadata.read_text(encoding="utf-8"))
    result = check_acceptance(record, metadata, hashlib.sha256(args.apk.read_bytes()).hexdigest())
    if args.verify_source:
        verify_source(metadata["sourceCommit"])
    if args.verify_ci:
        verify_ci(metadata)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()

# TinyFish key validation follow-up — 4 November 2026

The owner confirmed adding `TINYFISH_API_KEY` to GitHub Actions secrets. Its value was never requested,
read or copied into chat/browser instructions. The connected integration still cannot list secret metadata (403).
This confirmation supersedes the earlier missing-key observation; credential validity remains unverified.

A database-free validation was dispatched from source `3772fead4ebdeed396237dd3ec345edc63dfb16e`:

```sh
gh workflow run scrapers.yml --ref enhance/nutrition-budget-system-tests -f provider=tinyfish -f dry_run=true
```

[Run 41820473533](https://github.com/beezelbutt94/App/actions/runs/41820473533) failed before any step started.
GitHub's annotation states: “The job was not started because recent account payments have failed or your
spending limit needs to be increased. Please check the 'Billing & plans' section in your settings”.
The provider was not contacted and no database writes occurred. Fix account billing/runner availability, then
rerun this dry validation. A successful dry run establishes provider access/parsing, not the live database role.
Verify the restricted database identity before enabling the TinyFish-only schedule. The production schedule
remains in legacy mode; no global provider variable was changed.

The follow-up also fixes a real ingestion error: provider failures and degraded/empty mapping could return
success in required TinyFish-only mode. Two new negative regressions failed before the fix. All six new cases
now pass, preserving optional legacy supplements as warnings. The full current non-DB scraper run passes
117 tests with five explicit DB-only skips. The earlier isolated DB run passed all 116 tests present then.
Workflow YAML, Bash syntax and manual/configured provider routing were checked locally.

Another worker updated this branch with main's estimate-age/disclosure and store-route repairs. These were
merged without rewriting history; all 290 integrated backend tests and TypeScript compilation pass. No new
native release or production board deployment is implied. Follow-up evidence is in the system-results folder:
`tinyfish-key-followup-tests-20261104.log`, `key-followup-backend-tests-20261104.json` and
`tinyfish-dry-run-annotations-20261104.json`.

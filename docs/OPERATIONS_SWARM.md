# KoShiYam Operations Swarm

This layer **supervises existing running services**. It is not a second unrestricted AI backend.
The current launch decision remains **HOLD** until the independently reviewed
`docs/LAUNCH_CHECKLIST.md` and signed-APK acceptance record are complete.

## Agents

| Agent | Evidence (read only) | User outcome | Action it may propose |
| --- | --- | --- | --- |
| Website | Landing page, legal pages, admin login | Site reachable and truthful | Fix deployment, content or legal blockers |
| API | Health, planner unauthorized guard, AI availability | Plans generated safely without open gateway | PR fixing backend, restore provider only with owner approval |
| Data | Live price freshness for chains, recipe count | Shoppers see timely priced goods, not fabricated offers | Prioritized ingestion/quality repair |
| Scraper | Last Nightly prices run and real data freshness | New offers arrive with traceable imports | One guarded retry, or reviewed scraper PR |
| Android | APK metadata, streamed SHA-256, API version, signed-release acceptance | Installed APK is genuine and updateable | Recover original key and document real-device QA |
| Security | Admin authorization, planner authentication, response headers, Google provider | Private user/admin data stays protected | Review issues; no secret or policy edits automatically |
| Incidents | Eight quality CI jobs, recent production error counts | Failures are detected and routed to the right maintainer | Deduplicated incident issue plus tested maintenance PR |

## Execution

`.github/workflows/operations-swarm.yml` runs every four hours or manually.
The observer has read permissions on repository/actions and receives a database monitoring
credential only for counting failed incidents; it never prints records or changes rows.
The run produces the downloadable artifacts `ops-report/swarm.json` and
`ops-report/swarm.md`. A separate, least-privilege alert job creates a single open GitHub issue
if the supervisor detects a critical failure. A retry job has `actions:write` only and is
off unless repository variable `ENABLE_SWARM_SCRAPER_RETRY=true` is deliberately set.

The existing Nightly prices workflow remains the single ingestion writer; it is not duplicated.
Retry only occurs when data are stale, the last ingestion completed successfully more than
12 hours earlier, and no other ingestion is running. A failed run requires investigation,
not endless retries.

The existing `maintenance.yml` analyzes incidents and proposes **PRs only**. Its AI can never
review or approve its own results, decide launch readiness, set its own score, or override the
shielded CI and original Android signing identity. It cannot edit deployment secrets, issue
payments/refunds, delete data, or loosen food-safety checks on its own.

## Reward function, deliberately not self-granted

For each fixed check:
- Verified pass: **100 points**
- Warning: **50 points** and an actionable finding
- Failure: **0 points** and an actionable finding
- Unknown or missing evidence: **0 points**

Agent scores average their defined checks, and the global score averages all seven agents.
Any critical launch-blocking failure caps that agent at 40 and the global score at 49.
No score can turn `HOLD` into `READY` while an acceptance requirement remains open.
A service responding HTTP 200 is proof of reachability, not proof of real-device acceptance,
financial soundness, food/allergen safety, or legal readiness.

Each finding supplies an evidence URL, owner (agent/owner), smallest proposed remedy,
and what must be retested. The score measures verified customer benefit and safe operation,
not how many tool calls, tokens, commits, or tickets an AI generated.

## Limitations and owner prerequisites

- A GitHub repository secret `SUPABASE_SERVICE_ROLE_KEY` must be configured for the protected
  incident-count query. Without it, this part reports **UNKNOWN** instead of an invented PASS.
  Restrict GitHub environment/repository access; use a dedicated read-only monitoring service
  once database monitoring is isolated.
- `GH_TOKEN` is injected by the Actions runtime. Read-only jobs cannot merge or mutate
  a repo. The action to open a single issue is isolated in its own job.
- The monitoring report is stored as a CI artifact, not as a public user-facing endpoint,
  because it includes operational findings that might assist attackers.
- Signing-key restoration, Google OAuth/SMTP, live Stripe lifecycle testing, final legal
  approvals, real Android install/upgrade acceptance, and branch protection require the
  launch checklist; none is solved merely by adding agents.
- The daily `pins.yml`, scheduled `scrapers.yml`, and `maintenance.yml` remain in place.
  Do not run multiple simultaneous ingestion systems (Railway and GitHub) against one feed.
- Source for fixed definitions: `backend/scripts/ops/swarm-core.ts`.
  Independently gathered probes: `backend/scripts/ops/swarm-run.ts`.
  Behavioral tests: `backend/test/swarm.test.ts`.

## Verification

Run in the repository:

```bash
cd backend
npm ci
npm run typecheck
npm test
npx tsx scripts/ops/swarm-run.ts
```

The last command requires a networked environment and `GH_TOKEN` for GitHub evidence;
when `SUPABASE_SERVICE_ROLE_KEY` is not supplied, that monitoring signal remains unknown.
The workflow is the supported production invocation and archives the real output.

To inspect a current run open
[Operations Swarm Actions](https://github.com/beezelbutt94/App/actions/workflows/operations-swarm.yml).

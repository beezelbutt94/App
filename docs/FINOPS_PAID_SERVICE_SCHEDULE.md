# KoShiYam — paid-service schedule and cost guardrails

_6 November 2026, revised 21 December 2026. Schedule is UTC; Bulgaria is EET (UTC+2) in winter and EEST (UTC+3) in summer. Vercel/GitHub cron executions can be delayed._

> **21 December 2026:** КоШиЯм only makes menus and recipes. The three price workloads below are switched off:
> they have no schedule and run only when a person starts them by hand.

## Service windows and user-experience guarantees

| Workload | Trigger | Frequency | Financial policy |
|---|---|---|---|
| Grocery prices from official/open sources | GitHub Actions `scrapers.yml` | **Off.** Manual start only | No scheduled spend. The site does not use prices. |
| Optional TinyFish leaflet enrichment | `scrapers.yml` / `TINYFISH_DEALS_DAYS=0,3` | **Off.** Only inside a manual price run | Paid source; nothing starts it. A recurring run set up in the TinyFish account itself must be paused there. |
| AI product normalization | Vercel API `/api/cron/normalize` | **Off.** Not in `backend/vercel.json`; answers only with the cron secret and `AI_NORMALIZATION_ENABLED=1` | No scheduled spend. |
| Brochure search | GitHub Actions `brochures.yml` | **Off.** Manual start only | No scheduled spend. The brochure pages are gone. |
| Optional marketing drafts | Vercel API `/api/cron/normalize?job=board` | Monday 08:30 UTC | Remains **off** unless `BOARD_CMO_SCHEDULED=1` explicitly set; all content enters admin approval, never auto-published. |
| Error detection | GitHub Actions `operations-swarm.yml` | Every 4 hours | Keep critical observability and alerts, no paid agent. It has no price probe and starts no other job. |
| Error triage | GitHub Actions `maintenance.yml` | Daily 04:17 UTC | Cheap collection every day; paid Claude runs only when actual incidents exist. Review PRs before merge. |
| AI model change review | `maintenance.yml` | Mondays 05:43 UTC | Paid Claude only if a newer model is detected; no automatic model upgrades. |
| Signup, login, menu planning, recipes and ingredient lists, subscription validation, API and payment callbacks | App/API, on demand | **Always available** | Never defer these requests to paid-task windows. Preserve allergy safety. |

## Cost controls outside the repository

- Vercel **Spend Management**: configure budget alerts without the **Pause** action (pausing at 100% blocks production and violates the user-experience requirement). These team-level settings are managed via the Vercel dashboard or CLI; this repository does not set them.
- Vercel Agent and Build CPU dominate the 3–6 November 2026 invoice sample. Vercel Agent usage is development tooling, **not** these product cron jobs. Avoid unattended Agent sessions and repetitive automatic re-review; manage its own allowances separately.
- Vercel project settings: affected-project build skipping for `koshiyam-web` and `koshiyam-api`, and disabled preview builds for non-serving `scrapers`. Confirm in dashboard and with subsequent deployment history after changes.
- Keep production tests and release checks. Cancel superseded CI runs only for the **same PR**, never production CI (see PR #203).
- Preserve existing paid provider fallback when a user explicitly requests an AI-generated menu; do not impose office hours on user actions.
- Assess savings using **billed** costs, not hypothetical cost reductions. The Vercel FOCUS export on 3–6 November recorded $44.42 Vercel Agent, $21.49 Build CPU, and about $2.49 in other charges, for a total $68.40. This window is not a monthly projection.

## Post-deployment validation

1. Verify both cron paths and new frequencies in Vercel project's Cron Jobs panel after production deployment.
2. Confirm in GitHub Actions that no price or brochure run starts by itself, and check sample menus in web/Android.
3. Check all critical user flows at any hour, including auth, menu generation, offline sync and Stripe webhook signature verification.
4. Review Vercel Build CPU, Agent token charges and GitHub Actions execution volume after seven days; optimize further only if measured savings outweigh risk.

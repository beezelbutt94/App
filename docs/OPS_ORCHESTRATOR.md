# KoShiYam operations orchestration — phase 1

> **Status on 21 December 2026: switched off.** КоШиЯм only makes menus and recipes; it no longer shows or uses
> prices, shops, brochures or budgets. Price and brochure collection has no schedule and no push trigger
> (`scrapers.yml`, `kzp-prices.yml`, `brochures.yml`, `scrapers/railway.json`); a run happens only when a person
> starts one by hand. The code and the collected data stay. What follows describes the pipeline as it was built.

This is an incremental implementation plan, not a claim that an autonomous production orchestrator exists.

## Current operational chain
- [Nightly prices](../.github/workflows/scrapers.yml): `DATABASE_URL` required; `DATABASE_HOST_OVERRIDE` selects the Supabase session pooler; `TINYFISH_API_KEY` optional for weekly deals and Kaufland fallback; `GOOGLE_MAPS_API_KEY` optional for store placement. The job runs `python -m koshiyam_scrapers.run --sources kzp,kaufland,billa`.
- [Ingestion](../scrapers/koshiyam_scrapers/run.py): records per-chain `scraper_runs` statuses (`ok`, `degraded`, `failed`); a degraded source is not a verified fresh source.
- [Meal prices](../backend/src/planner/data.ts): `chain_data_fresh` checks a 48-hour window and the presence of valid offers. Missing offers fall back to baseline or clearly estimated prices.
- [Maintenance agent](../.github/workflows/maintenance.yml): collects incidents daily and can propose reviewed PRs. It cannot merge or deploy.
- [Release gate](APK_PUBLICATION.md): signed APK requires original keystore and protected release environment. No debug APK publication.
- [Launch authority](LAUNCH_CHECKLIST.md): HOLD until explicit release acceptance.

## Read-only freshness checker
`python3 .github/scripts/ops_freshness.py snapshot.json` evaluates a sanitized export of `scraper_runs`, expecting a JSON array with `chain_code`, `status`, `finished_at`. Exits 0 only when each of ten chains has a successful run no older than 48 hours. Test with `python3 -m unittest discover -s .github/scripts -p 'test_ops_freshness.py' -v`.

This is an **additional conservative operational signal**, not a substitute for `chain_data_fresh`, valid offer checks, or live database evidence. Some chains may legitimately lack permission to crawl; such exceptions must be reviewed and explicitly reflected in release policy, not silently treated as fresh. No production database access is required to run the checker on an export.

## Agent ownership and approval boundaries
1. Scraper/data agent: monitor source freshness, mapping coverage, price anomalies and missing catalog items; propose corrections; no automatic price fabrication.
2. Menu-quality agent: run realistic household/budget/allergen/variety regressions; never waive safety rules to pass tests.
3. Web/Android agent: test account sync, admin access and installation; no automatic privilege grants.
4. Reliability agent: inspect CI, Vercel/API and scraper incidents; open evidence-backed PRs.
5. Release agent: verify signed APK provenance, version and hash; never replace public binary without required approval.
6. Orchestrator: assign bounded tasks, deduplicate incidents, require evidence, maintain a decision log, and escalate owner-only blockers.

Score agents for verified fixes, accurate risk reports and regression coverage; penalize unsupported success claims and bypass attempts. Scores must never override security, financial or release gates.

## Owner-only checks
- Confirm GitHub Actions runner health and inspect the actual last Nightly prices execution.
- Verify repository `DATABASE_URL`, optional `TINYFISH_API_KEY` (or Vault fallback) and pooler host without exposing values.
- Verify database migrations and live `scraper_runs` plus current-offer coverage.
- Configure protected signing credentials, OAuth and external billing before release.
- Do not run both Railway and GitHub scheduled ingestion simultaneously without an intentional deduplication policy.

## PC web app phase
Extend the existing Next.js web app using the same Supabase identity and user-scoped APIs as Android. Build in sequence: shared menus/shopping/pantry synchronization, desktop dashboard, retailer brochures with provenance and validity, moderated forum, curated licensed video tips. Require RLS, moderation, consent and cross-device tests before public launch.

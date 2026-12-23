# KoShiYam system verification — 4 November 2026

> **Status on 23 December 2026: a record of 4 November.** The planner results below are those of the priced
> planner (budgets, baskets, offers), which was removed on 21 December, and the planner command no longer takes a
> price snapshot. Current verification is in `docs/LAUNCH_READINESS_2026-12-12.md`, sections 3.1 and 4.6.

**Overall: PARTIAL; release HOLD.** Source candidate `91f0d7d998c4327f86cea5e6523e4508b1aae0fd` on PR [#86](https://github.com/beezelbutt94/App/pull/86), integrated with main through `ff8a66a`.

## Results

| Area | Verdict | Evidence and limit |
|---|---|---|
| Backend | Pass | 266/266 tests; TypeScript compilation passes |
| Website/admin | Pass | 37/37 tests, TypeScript and Node 22 production build pass |
| Database | Pass | 37 clean Postgres/PostGIS migrations; household, Shield and board SQL pass |
| Scrapers, final source | Pass | 116/116 pass against the freshly migrated isolated DB, zero skips; Ruff passes. Focused scope/normalization regressions also pass. |
| Publication/operations checks | Pass | 25/25 tests; public APK publication gates retained |
| Dependency/source scan | Pass | Both npm audits: zero advisories. Ruff passes. Repository scanner: 371 files, zero secrets detected. These are bounded checks, not breach clearance. |
| Public production smoke | Pass | 20/20 ordinary website/API/admin/legacy HTTP checks; production main, not this candidate |
| Registration confirmation | Fail | Invalid verification token redirects to http://localhost:3000. Confirmation required, but fresh mailbox delivery and completed registration were not revalidated. |
| Google login | Fail | Hosted Supabase Google provider is disabled |
| Admin isolation | Partial | Code/SQL negative tests pass; live migrations deny mobile queue/session access. New signed channel and authenticated board UI have not been exercised in production. |
| GitHub security / CI | Fail | Main remains unprotected. Sudo sign-in pending. Actions cannot start: account billing/spending-limit error. CircleCI reports failed jobs and needs authenticated log access. Passing duplicate statuses are not substitute evidence. |
| TinyFish cutover | Partial | Explicit-key/scoped-role mode implemented. GitHub key absent; secret-management integration returns 403. Current schedule stays explicitly legacy; CMO schedule disabled. |
| Android / signed release | Partial | Earlier Nov 3 baseline: 18 debug + 18 release unit tests, debug/minified unsigned assembly, lint 0 errors / 56 warnings. Current merged native source lacks verified successful CI. Public download is still 1.3.9/code 13; no physical install/upgrade/notification acceptance. |
| Real billing and clinical adequacy | Not run | No live charge/refund or account deletion performed. Fibre, salt, micronutrients, individual child needs, diabetes management and actual kitchen results are not certified. |

## Reported household and planner coverage

For €300, two adults and children aged 5 and 1, both test catalogues generate seven days / 21 meals. Complete fixture catalogue: €121.22, 16 distinct dishes, no adjacent repeats, three eggs per adult reference week. Frozen METRO sample: €105.09 with five estimated-price lines, 15 dishes, no adjacent repeats; adult reference kcal 1,977–2,202, protein 69–127 g, fat 28–35% energy, produce 405–535 g per day. These are ingredient-table estimates, not a clinical assessment of the children or a current store quote. Price snapshot: one METRO Stara Zagora store, captured 3 November 2026.

Both catalogues generated 16/19 scenarios. Fixture keto/low-carb searches rejected excess daily carbohydrates rather than weakening the cap; €35 was infeasible. Frozen METRO data lacks library coverage for vegan, keto and milk-allergy combinations. Production auto mode can try the bounded AI fallback, but paid-provider success for those rejected cases was not verified. All generated cases passed the script's budget, day/meal coverage, safety, complete-basket, freshness, pack and quote-date assertions.

## Changes and security evidence

Six versioned prompts and typed hand-offs, deterministic allergy/diet exclusions, adult energy/macronutrient checks, child reference portions, whole-basket optimization, date-aware offer selection, cart-only swaps, SQL numeric auditing and two-day high-perishability routing are implemented. Swaps now recheck the complete stored menu's hard nutrition constraints, even if current preferences request only one meal. Admin outputs require current live admin sessions and a signed, replay-protected server channel; mobile clients have no queue grants. Paid admin attempts are atomically capped. A >=90% price-drop trigger quarantines before offer use.

Both new migrations and production-only paired server bridge were configured live. The source endpoints remain a candidate, not a verified production deployment. Hosted aggregate review found one administrator, zero public tables without RLS, zero anonymous-callable SECURITY DEFINER functions and zero credential-pattern matches in the inspected app-error fields. These bounded observations do not prove no breach occurred. Leaked-password protection, exposed-owner-password rotation, old preview secret snapshots, broad repository secrets and the legacy scraper provider-key capability remain open. Details: [platform security review](PLATFORM_SECURITY_REVIEW_2026-11-04.md) and [expert board](EXPERT_BOARD.md).

## Reproduction and evidence

- Backend: `cd backend && npm run typecheck && npm test -- --reporter=json --outputFile=<report.json>`.
- Web: `cd web && npm test && npm run typecheck && npm run build` (Node 22 for local production build).
- Planner: `cd backend && npx tsx scripts/planner-evaluation.ts <output.json> [frozen-price-snapshot.json]`.
- Python: `cd scrapers && pytest -q && ruff check koshiyam_scrapers tests tools`; final full isolated DB-backed run: 116/116 pass with zero skips, including the new restricted-role and normalization regressions.
- Isolated database: minimal `supabase/tests/auth_stub.sql`, every sorted migration, then `household_sharing.sql`, `shield.sql` and `expert_board.sql`. Never run test fixture scripts on the hosted project.
- Safety gates: `python3 -m unittest discover -s .github/scripts -p 'test_*.py'` (focused publication/release/freshness selection: 25 tests).
- Source scan: `python3 .github/scripts/check-secrets.py`; npm audits report zero advisories, not universal supply-chain safety.

The standalone interactive report and raw logs are in `/workspace/koshiyam-system-check-20261103/results-20261104.html` and adjacent timestamped JSON/logs. Historical `results.html` is the earlier 3 November report. PR checks are preserved in `pr86-observations.ndjson`; actual failed checks are not waived by green duplicate status checks.

## Remaining acceptance

Complete secure GitHub sudo sign-in and save main protection. Resolve Actions billing and inspect/fix CircleCI job logs with authenticated access. Provision a dedicated TinyFish Actions key and verify scoped database identity before switching the ingestion schedule. Fix hosted Auth Site URL/redirect handling, enable the intended Google client and verify real mailbox confirmation. Exercise the signed admin bridge/queue after deployment; leave CMO scheduling off until accepted. Coordinate secret rotation/restriction. Final exact-source Android CI, original-key signed APK and physical install/upgrade/notifications, billing sandbox/lifecycle, and individual clinical/kitchen validation remain outside the established evidence. No live charge, refund or user deletion was performed.

The public APK is still signed 1.3.9/code 13, SHA-256 `f6ec0359a56802d9e09db8d72a763ba417e976480f67f0121ac9247b540177e0`. Existing update checks are not proof that a new signed binary has been built or published.

## Subsequent key/configuration follow-up

The owner has since confirmed adding the TinyFish GitHub secret. A manual dry run was blocked before startup
by GitHub account billing; the key remains unverified. The branch also integrated main PR #85 and now passes
290 backend tests. Six new ingestion-status regressions pass (current Python run: 117 pass / 5 DB-only skips).
The tables above remain the source-pinned baseline report. See [the follow-up](TINYFISH_VALIDATION_2026-11-04.md)
for the exact run, source and failure evidence.

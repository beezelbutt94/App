# KoShiYam full-system test and planner results — 3 November 2026

Generated 2026-11-03T19:54:37.590650+00:00. Candidate branch `enhance/nutrition-budget-system-tests`, based on main `1cc0126`. Production still runs the deployed main source; these planner changes require PR integration.

**Verdict: PARTIAL.** All executed automated suites pass. Live registration/Google, real billing, authenticated deletion and device acceptance are incomplete. No launch approval or clinical certification is implied.

## Function-by-function results

| Function | Result | Evidence |
|---|---|---|
| Backend functions | **PASS** — 209/209 tests; typecheck passed | backend-tests.json; backend-result.json |
| Web routing, admin, auth feedback, legal links | **PASS** — 25 tests; TypeScript and production build passed under Node 22.23.4 | web-tests.log; web-typecheck.log; web-build.log |
| Android domain logic and debug/release packaging | **PASS** — 18 debug + 18 release tests; debug APK and minified unsigned release assembled | android-checks.log |
| Android release lint | **WARN** — 0 errors, 0 fatal findings, 56 warnings retained | android/app/build/reports/lint-results-release.xml |
| Database schema and household access | **PASS** — 29 migrations on isolated PostgreSQL 17; household access SQL passed | database-result.json; database-tests.log |
| Retail ingestion and store data | **PASS** — 99 Python tests; zero skips after both isolated-test DB variables were configured; Ruff and dependency consistency passed | scrapers-database-tests.log |
| APK publication/acceptance guards | **PASS** — 17 tests; new apex serves the existing APK with correct MIME/disposition/length/hash | publication-tests.log; apk-live-check.json |
| NPM dependency advisories | **PASS** — Backend and web: zero known advisory findings in the checked lockfiles | backend-audit.json; web-audit.json |
| Live website/API/admin/legacy routing | **PASS** — 20/20 HTTP checks; anonymous admin API denied | live-smoke.json |
| Hosted confirmation-link redirect | **FAIL** — Live invalid-link redirect destination remains http://localhost:3000 | live-smoke.json |
| Google sign-in | **BLOCKED** — Hosted provider reports enabled:false; full login was not performed | live-smoke.json |
| SMTP delivery and confirmed registration | **UNVERIFIED** — No fresh complete external-mailbox registration/confirmation run; redirect failure remains unresolved | Hosted Auth/SMTP access required |
| Live billing, portal, renewal, SCA/refund | **UNVERIFIED** — Local billing/webhook tests passed; no live purchase/refund performed; database has zero Stripe events/subscriptions | backend-tests.json; hosted aggregate checks |
| Account erasure and retention | **PARTIAL** — Anonymous deletion denied by contract test; authenticated deletion, Stripe cleanup and hosted cascade acceptance not exercised | protectedEndpoints.test.ts; device/live acceptance still needed |
| Offline shopping, barcode, GPS, notifications, accessibility | **UNVERIFIED** — Build/domain tests are not interaction evidence. No physical phone or usable emulator was available | Physical-device matrix remains open |
| Hosted security controls | **WARN** — Zero public tables without RLS in the checked aggregate; Stripe customer column is not client-writable. Nine SECURITY DEFINER warnings, disabled breached-password protection and unprotected main remain | supabase-security-advisors.json; hosted privilege checks |
| Clinical nutrition and therapeutic diets | **UNVERIFIED** — No clinical certification, micronutrient/fibre/sodium adequacy, infant feeding-stage or ketosis validation | docs/PLANNER_QUALITY.md |
| Public release APK acceptance | **BLOCKED** — Website still serves legacy 1.3.9/code 13. Local unsigned assembly is not an accepted signed launch artifact | apk-live-check.json; docs/RELEASE_ACCEPTANCE.md |

## Before/after: €300, two adults and children aged five and one

Same frozen prices and seed on both versions. Catalogue fixtures are separate from the live-price sample. The sample is one METRO store in Stara Zagora, captured 2026-11-03 at 19:19 UTC; it is not a binding quote or proof of the owner’s exact selected store. Nutrition numbers describe an adult reference portion, not each child.

| Measure | Before | After |
|---|---|---|
| Catalogue fixture family basket | €146.34 | €128.69 |
| Catalogue eggs/adult-equivalent/week | 19.5 | 9 |
| Catalogue daily adult-reference kcal | 1846–2219 | 2112–2217 |
| Catalogue daily adult-reference fat % | 28–54 | 22–34 |
| Catalogue minimum daily adult-reference produce | 265 g | 505 g |
| Sample METRO family basket | €120.31 | €93.76 |
| Sample METRO eggs/adult-equivalent/week | 31 | 10 |
| Sample METRO daily adult-reference kcal | 1879–2209 | 2001–2232 |
| Sample METRO daily adult-reference fat % | 25–53 | 23–36 |
| Sample METRO minimum daily adult-reference produce | 205 g | 365 g |
| Sample METRO unique dishes | 16 | 12 |
| Sample METRO adjacent-day dish repeats | 0 | 0 |

The revised METRO example has fewer unique dishes overall while removing egg dominance and improving macro balance. It still contains 21 meals across all seven days. Some days remain below the general 400 g adult produce goal; the planner reports unmet goals. A cheaper basket does not prove micronutrient adequacy.

## Scenario coverage

Catalogue fixtures: 18/19 scenarios generated; the €35 fixture is rejected as infeasible. Sample METRO: 15/19 generated; unsupported selections are reported instead of inventing priced products.

| Scenario | Catalogue | Sample METRO |
|---|---|---|
| reported-family | generated | generated |
| adult-budget-90 | generated | generated |
| adult-budget-150 | generated | generated |
| vegetarian | generated | generated |
| vegan | generated | no_recipes |
| pescatarian | generated | generated |
| keto | generated | no_recipes |
| low-carb | generated | generated |
| high-protein | generated | generated |
| gluten-free | generated | generated |
| egg-allergy | generated | no_recipes |
| milk-allergy | generated | generated |
| tight-budget | rejected | generated |
| two-weeks | generated | generated |
| five-meals | generated | no_recipes |
| single-dinner | generated | generated |
| adult-calorie-target-with-children | generated | generated |
| halal | generated | generated |
| month | generated | generated |

Every generated assessment checks exact day/meal coverage, allergy/diet rules, whole packs, basket budget, freshness and dated pricing. Future-trip projections use regular prices and are explicitly estimates. Unsupported diet/store combinations do not establish that the retailer lacks those foods; the selected price mapping/library coverage is insufficient.

## Sample revised METRO week

| Day | Breakfast | Lunch | Dinner | Adult-reference kcal | Protein g | Fat % | Produce g |
|---|---|---|---|---|---|---|---|
| 1 | Филийки с яйца в доматен сос | Хек на фурна с картофи и моркови | Пилешка супа | 2001 | 140 | 27 | 395 |
| 2 | Мляко с ориз | Ориз с грах и моркови | Паста с пиле и грах | 2216 | 93 | 23 | 470 |
| 3 | Филийки с яйца в доматен сос | Макарони на фурна със сирене | Паста с хек в доматен сос | 2162 | 117 | 31 | 410 |
| 4 | Мекици със сирене | Ориз с грах и моркови | Боб яхния | 2229 | 69 | 36 | 390 |
| 5 | Мляко с ориз | Паста с хек в доматен сос | Картофена яхния | 2203 | 94 | 25 | 395 |
| 6 | Пържени картофи с яйца | Ориз с грах и моркови | Боб яхния | 2232 | 78 | 36 | 390 |
| 7 | Мекици със сирене | Картофена яхния | Паста с хек в доматен сос | 2066 | 82 | 34 | 365 |

## Implemented changes

- Preserve children’s reference food allowance when adult calorie preferences change; include mixed-diet allocations.
- Return unknown nutrient data as unknown; recalculate model calorie labels from known ingredient quantities.
- Give AI recipes actual P/C/F and pack-price context, dated offers and practical raw/drained-weight guidance.
- Improve produce, macro balance, protein-family rotation, egg variety and adjacent-day repetition while respecting the hard budget.
- Compare complete rounded baskets, reuse packs across different dishes, reserve room for price changes, and allow free quality upgrades.
- Stop using expired quotes/discounts for later trips. Use valid prices or clearly marked bounded regular-price projections; apply the same rule to swaps and upgrades.
- Reject malformed days/meal slots and duplicate recipe IDs; reject gross ingredient-derived calorie deficits instead of disguising smaller food portions as financial savings.

## Limits and failures that remain

- Supabase invalid-link redirects still point to localhost despite the owner’s saved-setting confirmation. Complete external-mailbox confirmation/password-reset acceptance is not established.
- Google provider is disabled. Billing has no live end-to-end evidence. No live financial charge/refund, user deletion or production migration was performed.
- Android debug/release tests and unsigned packaging passed; no physical install/upgrade, offline lifecycle, camera/GPS/notification or accessibility interaction matrix was completed.
- Hosted breached-password protection is disabled; nine authenticated SECURITY DEFINER advisories require intended-access review. Seven server-only tables have informational no-policy notices; do not add broad policies merely to silence them. Main is unprotected.
- The hosted schema history may include changes from other open work; passing 29 clean-repository migrations is not a migration-history reconciliation.
- The website APK is still the legacy signed artifact. Signed-launch acceptance remains HOLD.
- Tests use fixtures and isolated database boundaries where appropriate; local billing/AI mocks do not prove actual external-service behaviour. No claim of a breach-free system is made.

## Evidence and reproduction

Machine-readable test cases: `backend-tests.json`; live checks: `live-smoke.json`; before/after datasets: `planner-*.json`; raw command logs and `results.json` accompany the downloadable report. The result directory contains no signing keys/passwords or exported user accounts.

Run the repository’s backend/web tests and builds, both Android variants, the clean-PostgreSQL migrations and household SQL, the scraper suite with both test database variables, and the 17 publication safety tests. Use `backend/scripts/planner-evaluation.ts` for deterministic planner reproduction. See [PLANNER_QUALITY.md](PLANNER_QUALITY.md) for the model’s references and bounds.

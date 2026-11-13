# KoShiYam development audit — For Claude

**Audit date:** 11 November 2026 (Europe/Sofia)  
**Repository:** [beezelbutt94/App](https://github.com/beezelbutt94/App)  
**Source baseline:** [a6b35db](https://github.com/beezelbutt94/App/commit/a6b35db893d0aaff7990c38a30c62b8c921684f6)  
**Release decision:** Keep the Android pilot on hold. Treat the web planner as implemented and exercised in production, with fresh acceptance still required. The production recipe catalog and editorial agent are unfinished.

## Evidence and scope

This handoff reconciles retrievable KoShiYam ChatGPT history, project screenshot findings recorded in issues, the 9 November PR audit, the 10 November landing report, GitHub issue and PR searches, and repository files. Chat history was retrieved by topic and is not an exhaustive export. GitHub status below reflects the audit snapshot, not future branch readiness. This audit did not rerun authenticated production sessions, inspect live Supabase or payment dashboards, or test an APK on a device. PR descriptions, user screenshots, earlier assistant reports and current GitHub merge state are different evidence. Repository README and launch notes include older statements and are useful for architecture and historical baselines.

The implementation documented in the repo is Next.js web, TypeScript API on Vercel, Supabase/Postgres and Supabase Auth, Python ingestion, and Kotlin/Compose with Room and WorkManager for Android. Earlier plans also mention Clerk and alternative hosts. Verify current configuration before treating a planned vendor as deployed. The new web menu engine must stay web-native. Android libraries belong to the separate companion client. The owner wants a Bulgarian-first product with BG/EN surfaces where established.

## What has landed and what it proves

| Area | Confirmed in GitHub or reported by a named source | Outstanding |
| --- | --- | --- |
| Web signup and planner | #189 and #195 landed email confirmation/signup work. #234 merged web menu generation, household/diet/allergy/store/budget onboarding, first free generation via backend quota enforcement and signed-in navigation cleanup. #243 records real generated six-day family menus. | Fresh Google and email signup, confirmation/reset redirects, reload/retry, exactly one free entitlement, complete onboarding and no signed-in marketing/login CTA across screen sizes. Verify current deployment SHA and authenticated state. |
| Family menus and cost integrity | #238 merged deterministic dish repetition checks. #245 merged estimated/unknown price disclosure and default omnivore tofu exclusion. #246 merged final grocery quantity/cost checks and family age regressions. #251 merged detergent-as-lemon offer exclusion. A prior chat reports production HTTP 200 and regression verification for #251. | #243 remains open. Repeat the production family case using a newly generated menu. Previously saved baskets can still contain the bad Frosch row. Verify quantities against recipes, childcare age scaling, nutrition claims, visible incomplete prices and policy consistency for vegetarian/vegan tofu. |
| Mobile web UX | #247 merged one-column menus, collapsible meals, grouped grocery cards, search/add pantry, small-unit display and bottom navigation. PR cites 10/10 CI and ready previews at the tested head. | Its acceptance record still lacked authenticated mobile screenshots and interactions. Test 320/375/430px and landscape, screen reader names, tap targets, menu history, pantry mutation, print and mobile nav. |
| Android account tools | #234 merged short-lived QR pairing with web approval, encrypted offline wallet, and personal recipe revision synchronization. PR body records production migration 20261110212530 applied/read back and API flag set. #215 merged five-tab UI and offline recipe browsing. #149 merged catalog/Room v6 integration and #131 Wi-Fi-only offer prefetch. | On a matching signed APK, verify QR-only Android entry, session binding, rejection of invalid/expired/already-consumed pairing, revoke/rebind/logout, offline cards, and Web/Android sync of profiles, preferences, households, menus, recipes and groceries. Validate conflict handling and account-cache separation. The downloadable legacy build cannot prove these changes. |
| Catalog foundation | #139 and #149 merged schema/import/publication code; #218 merged migration-manifest collision and schema contract guards. Earlier chat reports isolated PostgreSQL recovery, 67 loaded draft candidates, 28 with verified servings, and publish/retract/pin/RLS checks. | #182 remains open. Production schema was reported absent in prior read-only evidence. #252 recovery toolkit and #212/#214 remain open. No evidence of a verified backup and isolated restore from the real production baseline, a fully approved production recovery, or 2,000 published recipes. |
| Web content and design | #197 merged branded public pages, guides and official updates. #158 merged robots/sitemap. #247 improved signed-in views. #250 follows closed/superseded #242 and adds searchable categorized Tips and verified Changelog in preview. | #250 remains open. Its mobile result is inconclusive under protected preview. Catalog content is empty and editorial automation is absent. Design archive upload/sync in MagicPath was reported blocked. Verify deployed design and navigation page-by-page, including BG/EN landing choices, FAQ/help, blog/newsletter, release notes and authenticated workspace. |
| Grocery ingestion | #119, #122 and #121 landed matching, pack/loose-price tests, Bulgarian units, aisle ordering and offline offer TTL. #123 merged the promotion hash cache contract. #62 was previously reported deployed with ten fresh chains. #207 merged paid background AI scheduling. | Recheck current freshness and coverage from per-chain/per-store observations. Validate fallback, capture timestamps, offer scope, loyalty conditions and aisle categorization. Do not infer all Kaufland products from flyer coverage or health status. |
| CI, security and ops | #231 landed CI cost controls, with required CI [42892819771](https://github.com/beezelbutt94/App/actions/runs/42892819771) and Room upgrade emulator [42892819946](https://github.com/beezelbutt94/App/actions/runs/42892819946). #232 landed a combined eight-PR integration on [42897130933](https://github.com/beezelbutt94/App/actions/runs/42897130933). #175, #206, #191, #136, #126, #102 and #101 also landed. #203/#208 were closed as superseded by #231. | Reconcile CI startup/billing and duplicate CircleCI contexts with current head logs; historical failures do not establish today's root cause. Verify current dashboard/agent operation, privileges and alerts. Keep exact-head checks, reviewed diffs and branch protection. |
| Legal, billing and admin | #179 merged the official privacy regulator link. Stripe lifecycle, privacy/deletion and admin tooling exist in source. #191 merged privileged RPC live-session enforcement and #206 suppressed session/cookie logging. | #205/#155 legal placeholders, BG/EN terms/privacy/EULA/refund and contact data; verify legal copy for Peshets Ltd. Validate billing lifecycle, webhook idempotency, refunds, product isolation and GDPR deletion in controlled tests. Founder RBAC/admin entry and permission delegation are not accepted; reconcile #177/#113 and remove obsolete 13-section admin design while retaining required capabilities. |

## P0 — finish before release approval

### 1. Restore the production recipe catalog (#182)

- Read current production schema and migration ledger using read-only access. Verify `public.recipes`, `recipe_versions`, `recipe_catalog_changes`, `recipe_version_approvals` and #214's `recipe_pins`/operational tags prerequisites. Resolve #174's migration-version collision and #115's separate reported mismatch between `regional_reference_prices` and migration `20261105063000`. README's earlier all-migrations-applied statement predates the documented discrepancy.
- Review #252's recovery toolkit. Record a real private backup checksum and restore it in isolated PostgreSQL; confirm current version and migration baseline; replay migrations and prove catalog publish/withdraw, role isolation, direct-access policy, private pins and legacy compatibility. Synthetic CI and the reported 67-recipe seed drill are useful separate evidence.
- Obtain scoped production authorization against the reviewed SQL, maintenance window and rollback evidence. Apply only that scope, verify post-migration schema and ledger, and enable the new Recipe Book only after live smoke tests. Keep backup archives, connection strings and private evidence out of GitHub.
- Rebase and test #212/#214 in dependency order. Curate Bulgarian recipes from sources with documented reuse rights, including MenuMag candidates once rights are verified. Store provenance, portions, ingredient/step completeness, deduplication, tags and reviewed allergen evidence. Keep personal submissions private. Target at least 2,000 approved recipes; the isolated 67 and #212's 64 source candidates are distinct reported counts. #214 describes saved URL drafts; automatic URL fetching/extraction is unfinished. Verify text parsing and manual entry at the browser level. Confirm recipe generation action separately under #223.

### 2. Validate current web production and family planner

- Capture deployed web/API revisions and test the first-user path end-to-end: fresh signup → email or Google auth → household, children, diet, allergies, foods consumed, store selection and euro budget → first free menu → detail and grocery list. Test retries, failure/resume, returning and signed-out states. Verify history, swaps, filters, CSV/print and shared household rights. Recheck signup/recovery PR overlap (#148/#164/#167/#171/#190).
- Re-run #243: two adults and two children, six days, €300, omnivore, no allergies selected, then add explicit exclusions. The screenshot report recorded €107.52 and €117.81 with missing price lines, tofu and unclear savings. Inspect raw recipe quantities and pack math for 2.445 kg hake, 3.18 kg onions and 4.65 kg potatoes before declaring them wrong or right. Check a fresh basket for detergent/household-product exclusion and document what happens to affected history.
- Run ten distinct test cases: single adult; two adults; 2+2 ages 5/9; 2+2 ages 1/5; 2+2 teens; larger household; mixed-diet household; declared allergen plus ingredient exclusion; impossible budget; stale or unavailable price/stock. For each, save build SHA, inputs, expected result, actual result, and evidence. Check complete daily meals, Bulgarian cuisine, meaningful variety, exact recipe-to-cart trace, integer eggs, estimated weight for counted produce, package rounding, pantry deductions and bounded budgets. Separate verified prices, baseline estimates and unknown costs. Confirm whether owner wording requires tofu excluded across every diet or only default opt-in, then resolve current #245/#210 behavior against that decision. Never infer allergen clearance from a recipe tag.
- Test the actual signed-in web UI across viewports. Protected preview access and CSS/source assertions alone leave #217 and #241 visual acceptance open. #236 is closed in the GitHub issue search, but repeat behavior still belongs in acceptance.

### 3. Accept one Android APK, then publish

The latest candidate returned is [#253](https://github.com/beezelbutt94/App/pull/253), versionCode **101005**, versionName **1.4.0+1005.a6b35db**, source **a6b35db**, [run 42977319398](https://github.com/beezelbutt94/App/actions/runs/42977319398), APK SHA-256 `6966522e65fa62fae949ec03d4b319f3761301fae9f475e4027d94636e118905`. PR records static signature/package/SDK validation. #249 is older and open; #211 is the historical gate case. On main, [download metadata](../web/public/download/koshiyam.json) still declares **1.3.9 / code 13**. The missing Google button was observed on a legacy APK; current direction is QR-only Android pairing, with Google sign-in on the web as applicable. Reconcile the #253/runbook wording requiring Android Google auth with the owner's revised flow through a reviewed acceptance decision. Preserve a real identity acceptance check and do not silently skip the gate.

Run clean install and in-place upgrade on supported physical devices, retaining data; test web approval/device matching, QR denial/retry, cross-account isolation, offline loyalty barcodes for Kaufland/Lidl and other supported cards, offline menus/recipes/groceries, resync, notifications and price refresh. Use the same signed bytes for approval and delivery. Record evidence for all thirteen gates from [acceptance.json](release/acceptance.json): automated tests, release build, install/upgrade, authentication, onboarding, menus/safety, shopping/offline, billing, privacy/deletion, security, data/operations, delivery/legal and pilot approval. Main was `not_ready`, candidate null and 0/13 passed at this audit. After approval, run the gate on the candidate branch and compare live APK bytes/hash, HTTP headers, metadata and `/api/version`. [Publication runbook](APK_PUBLICATION.md).

### 4. Operations and ownership

- Validate current repo rules, duplicate check contexts #216, runner failure #180/#75, #150 exact-head policy, paid-service budgets #181 and current post-merge deployment/health. Use recent run evidence, not November 9/10 counts. No unreviewed dependency upgrades with the release batch. Group overlapping PRs only after checking intent, touched files, schema, current required checks and independent evidence.
- Resolve access/security issues #183/#204 with normal-user, admin, owner and revoked-session coverage. Define one recoverable emergency stop/restore procedure for #185/#187, with staged rehearsal and clear service ownership. Confirm monitored route/worker health, incident triage and backups under #94. Verify DNS/TLS across web, admin and API, hosted OAuth/SMTP redirects, and separately confirm pending Relvato TXT/meta verification before declaring DNS complete.
- Check billing and legal gaps before expansion. Use reviewable sandbox lifecycle evidence for checkout, refund, cancellation, webhook delivery and account deletion. Open #184/#186 complimentary Premium grants overlap and should have one reviewed implementation if still wanted. Optional ads #198 and related #199/#200 are default off pending an explicit product decision.

## P1/P2 — unfinished scope and acceptance

| Workstream | Required outcome |
| --- | --- |
| Grocery data and FinOps | Cover all discoverable Kaufland food categories including specialty lines, with missing SKU/category accounting and dated official-source coverage. Recheck all ten chains, mapping rates, fallbacks (including regional foodprice.bg data where verified), pack weight, loyalty, spoilage, and per-store prices. Verify TinyFish/Firecrawl/BrowserAct adapters, staging quarantine, idempotency, empty-scrape fallback and price anomaly alerts before promotion. Evaluate #146/#178 against current schema; cache by normalized content hash, batch distinct inputs, escalate invalid rows and route unresolved ones to review. Measure real cost, freshness and quality. |
| Web and Android parity | Keep the web's full tools and Android's lighter scope without forums or tips. Test household/user preferences and list edits both ways, offline read/write paths, cache separation and upgrade data retention. Verify selected-store Wi-Fi/charging prefetch, sync conflict handling, shopping progress, pantry inventory, aisle grouping, provenance and wholesale-pack guard. Review #117/#124/#128/#142/#153/#154. |
| Product and content | Complete verified MagicPath-to-code comparison across the agreed page inventory, polish landing paths and signed-in workspace, and finish #241. Separate categorized tips/techniques from deployed changes/maintenance. Deliver searchable editorial content, verified release evidence and owner-approved publication workflow. Confirm newsletter scope and consent, forum posting/replies/reporting/moderation and managed videos/brochures from #103. Consolidate #172/#168 against #250 and #176/#213 against #247. |
| Agents and reusable workspace | Verify Sites dashboard #175 displays release/QA evidence and the ten test cases. Test scraper, data quality, release, editorial and error agents with bounded access and observable outcomes. Verify operations orchestrator and scheduled price, supermarket, Kaufland and competitor reports using run logs. Treat proposed agent reward/scoring as optional until requirements are agreed. |
| Later roadmap | Evaluate #144 zero-waste logic integration, #240 family quality and PWA snapshots, receipts, additional alerts and ROI-gated ads after the core journeys. Avoid reintroducing stale duplicate features from the overlapping roadmap issues. |

## Repository inventory at audit

GitHub returned **25 open issues** and **66 open PRs**. Counts describe the returned search results. Recent-merge evidence below covers 40 results; earlier merges cited above can predate that window. The two prior audits counted 85 and 89 open PRs at different points; the November 10 report also recorded 77 after a landing round. Those counts are historical. Inventory status is separate from acceptance, including where PR body checklists predate actual merges.

<details>
<summary>Open GitHub issues (25)</summary>

| GitHub | Title |
| --- | --- |
| [#243](https://github.com/beezelbutt94/App/issues/243) | P1: Real family-menu smoke test — missing item prices shown with complete-looking total and unwanted tofu |
| [#241](https://github.com/beezelbutt94/App/issues/241) | Web: restore agent-managed Blog + deployed Changelog and fix mobile menu UX |
| [#223](https://github.com/beezelbutt94/App/issues/223) | P1: Missing recipe generation action in web Recipe Book; menu generation Android-only |
| [#217](https://github.com/beezelbutt94/App/issues/217) | P0/P1: KoShiYam mobile web screenshots — 3-column overflow, quantities, price provenance and menu history UX |
| [#216](https://github.com/beezelbutt94/App/issues/216) | P0 CI: duplicate CircleCI gha checks — green pipeline linked to unseen-reels-platform, other fails at 0s |
| [#205](https://github.com/beezelbutt94/App/issues/205) | P0 Legal: remove live terms/privacy/EULA/refund placeholders with verified owner details |
| [#204](https://github.com/beezelbutt94/App/issues/204) | P0 Security hardening and design-to-production reconciliation — evidence and release gates |
| [#198](https://github.com/beezelbutt94/App/issues/198) | KoShiYam: optional ads/rewarded-video ROI gates + quiet toast UX (default OFF) |
| [#187](https://github.com/beezelbutt94/App/issues/187) | P0 Operations: owner-only reversible emergency maintenance shutdown and restore |
| [#185](https://github.com/beezelbutt94/App/issues/185) | P0 founder emergency stop/restore — safe web/API ingress and external-agent egress isolation |
| [#183](https://github.com/beezelbutt94/App/issues/183) | P0 pre-merge security gates: login CSRF, revoked Admin sessions and official notices |
| [#182](https://github.com/beezelbutt94/App/issues/182) | P0: recipe catalog schema absent from production Supabase despite merged #149 |
| [#181](https://github.com/beezelbutt94/App/issues/181) | P1 FinOps: measure KoShiYam unit economics and cut Vercel AI/build costs without weakening release gates |
| [#180](https://github.com/beezelbutt94/App/issues/180) | P0 CI: GitHub Actions startup_failure on clean PR runs despite green CircleCI |
| [#174](https://github.com/beezelbutt94/App/issues/174) | P1 · PR #146: колизия на Supabase migration version 20261105090000 спрямо merged #149 |
| [#160](https://github.com/beezelbutt94/App/issues/160) | KoShiYam competitive roadmap — P0 reliability, grocery optimization, web/Android parity |
| [#159](https://github.com/beezelbutt94/App/issues/159) | KoShiYam Master Roadmap: reliable Chef, grocery optimization, Web/Android parity and premium UX |
| [#157](https://github.com/beezelbutt94/App/issues/157) | P1 field QA: unrealistic bulk packs and 12–15 EUR estimated produce in Android grocery list |
| [#155](https://github.com/beezelbutt94/App/issues/155) | P0 release blocker: 1.3.9 legal 404 and unfilled company/contact details on first-party policy pages |
| [#150](https://github.com/beezelbutt94/App/issues/150) | P0 integration gate: required checks block merges; reconcile KoShiYam PR chain and 13 release gates |
| [#135](https://github.com/beezelbutt94/App/issues/135) | Product roadmap: competitor-backed everyday grocery and meal-planning UX (P0–P2) |
| [#103](https://github.com/beezelbutt94/App/issues/103) | KoShiYam Web Phase 2 — shared accounts, weekly planner, forum, editorial media and verified agent orchestration |
| [#94](https://github.com/beezelbutt94/App/issues/94) | Operation Swarm: production attention required |
| [#78](https://github.com/beezelbutt94/App/issues/78) | Recipe diversity and grocery quantity E2E regression from real Android screenshots |
| [#75](https://github.com/beezelbutt94/App/issues/75) | GitHub Actions runners fail before setup; CircleCI workaround active |

</details>

<details>
<summary>Open pull requests (66)</summary>

| GitHub | Title |
| --- | --- |
| [#253](https://github.com/beezelbutt94/App/pull/253) | Release candidate: signed KoShiYam APK for a6b35db |
| [#252](https://github.com/beezelbutt94/App/pull/252) | Issue #182: fail-closed catalog recovery toolkit and private backup/restore controls |
| [#250](https://github.com/beezelbutt94/App/pull/250) | Web: synchronize Tips and verified Changelog with latest main (#241) |
| [#249](https://github.com/beezelbutt94/App/pull/249) | Release candidate: signed KoShiYam APK for 564ecee |
| [#240](https://github.com/beezelbutt94/App/pull/240) | feat(web): premium family menu quality + offline PWA snapshots |
| [#237](https://github.com/beezelbutt94/App/pull/237) | build(deps): bump the android-minor-patch group across 1 directory with 23 updates |
| [#235](https://github.com/beezelbutt94/App/pull/235) | build(deps): bump the web-minor-patch group across 1 directory with 5 updates |
| [#229](https://github.com/beezelbutt94/App/pull/229) | Install Vercel Speed Insights |
| [#228](https://github.com/beezelbutt94/App/pull/228) | build(deps): bump the backend-minor-patch group in /backend with 5 updates |
| [#226](https://github.com/beezelbutt94/App/pull/226) | build(deps): bump actions/upload-artifact from 4.6.2 to 7.0.2 |
| [#225](https://github.com/beezelbutt94/App/pull/225) | build(deps): bump anthropics/claude-code-action from 1.0.267 to 1.0.269 in the actions group across 1 directory |
| [#222](https://github.com/beezelbutt94/App/pull/222) | test(integration): combined #219–#221 web regression candidate (#217) |
| [#221](https://github.com/beezelbutt94/App/pull/221) | fix(web): flag oversized historical bulk packages (#217) |
| [#220](https://github.com/beezelbutt94/App/pull/220) | fix(web): disclose estimated basket totals and savings (#217) |
| [#219](https://github.com/beezelbutt94/App/pull/219) | fix(web): readable mobile menus and fractional quantity review (#217) |
| [#214](https://github.com/beezelbutt94/App/pull/214) | feat(recipe-book): private pins, two-tab recipe book, modal drafts and operational tags |
| [#213](https://github.com/beezelbutt94/App/pull/213) | feat(web): sync MagicPath navigation, menus, shopping, help and public pages |
| [#212](https://github.com/beezelbutt94/App/pull/212) | feat(recipes): Bulgarian cuisine-only 2,000 recipe intake safeguards |
| [#210](https://github.com/beezelbutt94/App/pull/210) | Personalize menus with consumed-food list and opt-in tofu |
| [#201](https://github.com/beezelbutt94/App/pull/201) | feat(web): calm dismissible toast for transient grocery actions |
| [#200](https://github.com/beezelbutt94/App/pull/200) | feat(finops): optional ads decision gate — no SDK, default OFF |
| [#199](https://github.com/beezelbutt94/App/pull/199) | feat(ux): fail-closed advertising policy and quiet transient notifications |
| [#190](https://github.com/beezelbutt94/App/pull/190) | fix(web-auth): block drive-by email OTP login CSRF |
| [#186](https://github.com/beezelbutt94/App/pull/186) | feat(billing): founder-only complimentary Premium grants without Stripe records |
| [#184](https://github.com/beezelbutt94/App/pull/184) | feat(owner): auditable time-bound Premium grants without Stripe mutations |
| [#178](https://github.com/beezelbutt94/App/pull/178) | fix(db): resolve promo delta migration version collision (#174) |
| [#177](https://github.com/beezelbutt94/App/pull/177) | feat(security): founder-only staff RBAC, audit markers, MFA and isolated admin portal |
| [#176](https://github.com/beezelbutt94/App/pull/176) | feat(web): complete KoShiYam landing and unified web app visual redesign |
| [#173](https://github.com/beezelbutt94/App/pull/173) | feat(web): private personal recipe book and safe import drafts |
| [#172](https://github.com/beezelbutt94/App/pull/172) | feat(web): chronological blog, verified releases and scheduled maintenance sections |
| [#171](https://github.com/beezelbutt94/App/pull/171) | fix(web-auth): verify email token-hash confirmation callbacks without touching Admin |
| [#169](https://github.com/beezelbutt94/App/pull/169) | feat(planner,web): user-selected meal style and modest portion sizing |
| [#168](https://github.com/beezelbutt94/App/pull/168) | feat(web): public news tabs driven by releases and approved maintenance issues |
| [#167](https://github.com/beezelbutt94/App/pull/167) | fix(web-auth): verify email confirmation and recovery token hashes |
| [#166](https://github.com/beezelbutt94/App/pull/166) | docs(legal): verified PESHETS LTD identity, UIC and registered office |
| [#164](https://github.com/beezelbutt94/App/pull/164) | fix(web): add public signup with name, nickname and password validation |
| [#163](https://github.com/beezelbutt94/App/pull/163) | fix(web): protect unverified menus and legal disclosures on current main |
| [#154](https://github.com/beezelbutt94/App/pull/154) | fix(android/planner): user-reported wrong legal links and oversized grocery multipacks |
| [#153](https://github.com/beezelbutt94/App/pull/153) | fix(web): transparent shopping price provenance + web/Android completion contract |
| [#148](https://github.com/beezelbutt94/App/pull/148) | fix(web): QA onboarding, recovery, legal navigation and pantry search |
| [#146](https://github.com/beezelbutt94/App/pull/146) | feat(finops): opt-in promotion delta queue and validated SHA-256 cache cascade |
| [#145](https://github.com/beezelbutt94/App/pull/145) | docs(release): gated public web and Android update preparation |
| [#144](https://github.com/beezelbutt94/App/pull/144) | feat: add read-only zero-waste grocery audit |
| [#142](https://github.com/beezelbutt94/App/pull/142) | feat(grocery): shopping-mode groups, recipe reasons and transparent subtotals |
| [#134](https://github.com/beezelbutt94/App/pull/134) | feat(recipe-catalog): reconcile versioned recipes and safe importer with current main |
| [#128](https://github.com/beezelbutt94/App/pull/128) | fix(planner): estimate counted produce, preserve egg pieces and validate add-on units |
| [#127](https://github.com/beezelbutt94/App/pull/127) | feat(catalog): deterministic legacy recipe import and admin-reviewed publication |
| [#124](https://github.com/beezelbutt94/App/pull/124) | fix(grocery): prevent disproportionate wholesale packs in shopping lists |
| [#120](https://github.com/beezelbutt94/App/pull/120) | feat(recipe-catalog): versioned Supabase recipe schema and safe product-ingredient matching |
| [#117](https://github.com/beezelbutt94/App/pull/117) | feat(android): everyday shopping progress on Home using existing offline data |
| [#116](https://github.com/beezelbutt94/App/pull/116) | design(web): everyday-first landing, accessible mobile navigation and honest savings copy |
| [#115](https://github.com/beezelbutt94/App/pull/115) | feat(pricing): verified regional reference price fallback for missing store prices |
| [#113](https://github.com/beezelbutt94/App/pull/113) | feat(android): expose role-verified Admin entry from Settings |
| [#107](https://github.com/beezelbutt94/App/pull/107) | feat(ops): make Web login, session isolation, forum and media part of launch gates |
| [#100](https://github.com/beezelbutt94/App/pull/100) | Android: show actionable Google Credential Manager errors |
| [#92](https://github.com/beezelbutt94/App/pull/92) | Isolate scraper credentials and reject denied crawl permissions |
| [#58](https://github.com/beezelbutt94/App/pull/58) | build(deps): bump androidx.compose:compose-bom from 2024.12.01 to 2026.09.00 in /android |
| [#57](https://github.com/beezelbutt94/App/pull/57) | build(deps): bump com.android.application from 8.7.3 to 9.5.1 in /android |
| [#56](https://github.com/beezelbutt94/App/pull/56) | build(deps): bump gradle-wrapper from 8.11.1 to 9.9.0 in /android |
| [#54](https://github.com/beezelbutt94/App/pull/54) | build(deps): bump actions/setup-java from 4 to 6 |
| [#51](https://github.com/beezelbutt94/App/pull/51) | build(deps): bump actions/setup-node from 4 to 7 |
| [#50](https://github.com/beezelbutt94/App/pull/50) | build(deps): bump android-actions/setup-android from 3.2.2 to 4.0.4 |
| [#49](https://github.com/beezelbutt94/App/pull/49) | build(deps-dev): bump typescript from 5.9.3 to 7.0.2 in /web |
| [#48](https://github.com/beezelbutt94/App/pull/48) | Bump typescript from 5.9.3 to 7.0.2 in /backend |
| [#47](https://github.com/beezelbutt94/App/pull/47) | build(deps-dev): bump @types/node from 22.20.5 to 26.6.6 in /web |
| [#46](https://github.com/beezelbutt94/App/pull/46) | Bump @types/node from 22.20.5 to 26.6.6 in /backend |

</details>

<details>
<summary>Recent merged pull requests (40)</summary>

| GitHub | Title |
| --- | --- |
| [#251](https://github.com/beezelbutt94/App/pull/251) | Fix planner matching dish detergent as lemons |
| [#246](https://github.com/beezelbutt94/App/pull/246) | Fail closed on incomplete family shopping quantities (#243) |
| [#247](https://github.com/beezelbutt94/App/pull/247) | feat(web): mobile-first recipe, grocery and pantry UX improvements |
| [#245](https://github.com/beezelbutt94/App/pull/245) | Fix estimated price disclosure and default tofu selection (#243) |
| [#238](https://github.com/beezelbutt94/App/pull/238) | Fix family menu repetition gate (#236) |
| [#234](https://github.com/beezelbutt94/App/pull/234) | Restore web menu generation, onboarding and shared Android account tools |
| [#232](https://github.com/beezelbutt94/App/pull/232) | Integrate eight reviewed KoShiYam PRs with one combined CI pass |
| [#126](https://github.com/beezelbutt94/App/pull/126) | test(grocery): mixed-diet side quantity regression |
| [#136](https://github.com/beezelbutt94/App/pull/136) | docs: consolidate outstanding KoShiYam checklists and release blockers |
| [#101](https://github.com/beezelbutt94/App/pull/101) | test: define reproducible KoShiYam auth, menu and production acceptance cases |
| [#102](https://github.com/beezelbutt94/App/pull/102) | docs: evidence-based production audit and separate Web/Android critical backlogs |
| [#119](https://github.com/beezelbutt94/App/pull/119) | fix(scrapers): avoid false juice-prefix exclusions in Bulgarian matching |
| [#218](https://github.com/beezelbutt94/App/pull/218) | ci(db): prevent recipe catalog migration collisions and missing schema contracts (#182) |
| [#206](https://github.com/beezelbutt94/App/pull/206) | fix(security): suppress cookie and session tokens in operational error logs |
| [#122](https://github.com/beezelbutt94/App/pull/122) | test(scrapers): Bulgarian multipack and loose-price regression matrix |
| [#175](https://github.com/beezelbutt94/App/pull/175) | feat(ops): Bulgarian KoShiYam Sites QA and release evidence workspace |
| [#231](https://github.com/beezelbutt94/App/pull/231) | ci(finops): reduce Actions waste without changing app behavior |
| [#215](https://github.com/beezelbutt94/App/pull/215) | feat(android): align 5-tab UI with MagicPath and add offline recipe browsing |
| [#191](https://github.com/beezelbutt94/App/pull/191) | fix(staff): live-session enforcement in all privileged RPCs |
| [#125](https://github.com/beezelbutt94/App/pull/125) | test(grocery): household aggregation and pack rounding regressions |
| [#207](https://github.com/beezelbutt94/App/pull/207) | finops: schedule paid background AI without limiting user requests |
| [#197](https://github.com/beezelbutt94/App/pull/197) | feat(web): branded public design, guides and official updates without Auth overwrite |
| [#195](https://github.com/beezelbutt94/App/pull/195) | fix(web-auth): public signup with name, nickname and safe email recovery |
| [#194](https://github.com/beezelbutt94/App/pull/194) | fix(planner): quantity sanity and grocery pack sizing on current main |
| [#193](https://github.com/beezelbutt94/App/pull/193) | test(ops): detect broken public routes before KoShiYam launch |
| [#189](https://github.com/beezelbutt94/App/pull/189) | fix(web-auth): require explicit same-origin email confirmation before creating session |
| [#158](https://github.com/beezelbutt94/App/pull/158) | fix(web): add robots.txt and localized sitemap from Afterward audit |
| [#179](https://github.com/beezelbutt94/App/pull/179) | fix(web/legal): restore official CPDP HTTPS link in BG and EN privacy policies |
| [#95](https://github.com/beezelbutt94/App/pull/95) | fix(ci): keep signed APK release candidates in draft until verified acceptance |
| [#133](https://github.com/beezelbutt94/App/pull/133) | fix(planner): validate recipe units, group servings and whole-piece groceries |
| [#156](https://github.com/beezelbutt94/App/pull/156) | test(integration): apply grocery, Today, saved recipe views and quantity safety to current main |
| [#149](https://github.com/beezelbutt94/App/pull/149) | release(android): integrate catalog, Room v6 and resumable client for next signed APK |
| [#139](https://github.com/beezelbutt94/App/pull/139) | feat(recipe-catalog): release-candidate schema, draft importer and reviewed publisher on current main |
| [#131](https://github.com/beezelbutt94/App/pull/131) | feat: Wi-Fi-only offline promotion prefetch from verified user stores |
| [#130](https://github.com/beezelbutt94/App/pull/130) | fix(db): restrict measurement registry reads to authenticated users |
| [#123](https://github.com/beezelbutt94/App/pull/123) | feat(ingestion): add pre-LLM promotion hash cache contract and tests |
| [#129](https://github.com/beezelbutt94/App/pull/129) | design(web): weekly meal overview with per-day recipe navigation |
| [#121](https://github.com/beezelbutt94/App/pull/121) | feat: verified Bulgarian pack units, aisle order, and offline promotion TTL |
| [#111](https://github.com/beezelbutt94/App/pull/111) | fix(ci): restore Android store-picker compile with setup-android v4 |
| [#97](https://github.com/beezelbutt94/App/pull/97) | Fix/planner excessive egg cart 20261105 |

</details>

## Suggested starting sequence for Claude

1. Read this audit with [main's launch checklist](LAUNCH_CHECKLIST.md), [earlier open work](OPEN_WORK_2026-11-05.md), [PROGRESS.md](../PROGRESS.md) and [the acceptance record](release/acceptance.json). Refresh GitHub states and pin the tested Git, deployed and APK revisions.
2. Start authenticated web/family QA and the ten-case evidence matrix against the current deployment. Open a focused regression PR only for issues still reproduced on current main.
3. Review #252 and complete the private production-baseline restore evidence for #182. Only then take the documented, scoped recovery and #212/#214 forward.
4. Finish #250's real mobile checks and editorial workflow, then reconcile overlapping web PRs. Independently complete physical-device acceptance for the selected signed APK.
5. Write dated evidence and a disposition for each tracked issue or PR: delivered and accepted, delivered with validation pending, still open, blocked, or superseded. Record old saved basket behavior, catalog import counts and any newly discovered blocker explicitly.

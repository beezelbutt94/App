# КоШиЯм launch verification · 20 December 2026

**Release decision — hold.** The inventory describes main at `afe9c18882c1b1351e7246ca6371caae4f241e2d`. The accompanying branch is a review candidate only. Working means the specified observation succeeded. It does not imply a verified authenticated journey. PARTIAL includes source-backed functions where integration is [UNCONFIRMED — VERIFY]. Changes below are proposed in Git and have no production effect until approved and deployed.

## 1. Inventory and source evidence

The Next application builds the public site, signed-in application and founder dashboard together. Route groups in source paths are omitted in the browser. The route index below enumerates 49 pages, 20 handlers and 12 backend entry points. The existing Android client is included for compatibility and QA at the owner's request.

| Module/Surface | Exact Route/File/API | Status | Evidence | Fix Needed |
|---|---|---|---|---|
| Landing, guides and help | /, /en, /guides, /help, web/app/(en)/en | WORKING | Public HTTP 200 on the named routes | Check translated links and mobile navigation |
| Editorial | /tips, /changelog, web/lib/editorial.ts | WORKING | Public HTTP 200, static articles and verifiedReleaseNotes | Check detail links and release evidence |
| Search and offline entry | /robots.txt, /sitemap.xml, /offline | WORKING | Public HTTP 200 | Inspect indexing and test installed offline navigation separately |
| Authentication | /app/login, /app/signup, /app/password-reset, /app/auth/callback, backend/api/auth/signup.ts | PARTIAL | Anonymous dashboard and registration reach login modes | Confirm email link, Google consent, refresh, reset and logout |
| Household, stores and stock | /app/onboarding, /app/preferences, /app/api/stores, changeHouseholdStock | PARTIAL | Server actions in web/app/(bg)/app/preferences/actions.ts | Check household scaling, units, restrictions, stock and denied geolocation |
| Dashboard and generation | /app, /app/api/generate, /app/api/generation-status, backend/api/plan/generate.ts | PARTIAL | backend/src/planner/generate.ts and quota.ts | Confirm polling, terminal errors, quotas and persist/reload |
| Menu, swap, export | /app/menus/[id], /app/api/swap, /api/menus/swap, /app/menus/[id]/export | PARTIAL | backend/src/planner/swap.ts, backend/src/domain/grocery.ts | Test safety, replacements, EUR and ownership end to end |
| Shopping and offline | /app/shopping, /app/api/grocery-check, /app/api/offline-snapshot | PARTIAL | web/lib/offlineDb.ts, web/lib/shoppingClient.ts, web/public/offline.html | Confirm exact acknowledgements, logout and account switch under interruption |
| Personal recipe book | /app/recipes, /app/api/recipes/import | PARTIAL | savePersonalRecipeDraft, deletePersonalRecipe, pinMealToBook in web/app/(bg)/app/recipes/actions.ts | Test own content, import limits and pin isolation independently of catalogue |
| Cards and device binding | /app/cards, /app/cards/[id]/barcode, /app/api/pair, /api/auth/pair | PARTIAL | saveCard and deleteCard, supabase/tests/device_pairing_cards.sql | Check barcode privacy and one-use pairing between two devices |
| Account | /app/account, /app/api/account, /api/account/delete | PARTIAL | web/components/AccountSettings.tsx | Confirm closure on disposable QA user and local purge |
| Forum | /forum, /forum/[id], web/app/(bg)/forum/actions.ts | PARTIAL | Public list 200, createForumPost, createForumReply and reportForumContent | Verify moderation and hidden content |
| Blog and feeds | /blog, /en/blog, web/lib/blog.ts, blog_posts | PARTIAL | Both lists returned 200, founder_set_blog_status controls languages | Ensure withdrawn entries stay hidden across feeds and outages |
| Brochures and media | /broshuri, /en/brochures, /media, media_library | PARTIAL | Public HTTP 200, web/lib/brochures.ts | Test dates, tracking variants, expiry and empty gallery |
| Founder identity | /admin/login, web/proxy.ts, web/lib/admin.ts, backend/src/adminAuth.ts | PARTIAL | Confirmed founder identity, am_i_admin and server session checks | Prove non-founder denial, grant removal, refresh and logout |
| Dashboard | /admin, GET /api/health?admin=dashboard | PARTIAL | backend/src/adminApi.ts reads admin_metrics, admin_scraper_health, admin_ai_cost_by_user, admin_infra_metrics and operating tables | Verify display, filters, resolution and audit rows |
| People and finance | /admin/people, /admin/finance, /api/health?admin=users, /api/health?admin=finance | PARTIAL | profiles, subscriptions, user_roles, user_blocks, finance_entries, finance_settings and admin_audit | Test RBAC, amounts, rate handling and range queries |
| Catalog Control | /admin/catalog, web/lib/catalogData.ts, web/lib/catalogModel.ts | PARTIAL | chains, ingredients, products and prices reads plus local browser lists | Test filters, missing data and local-only controls |
| Editorial admin | /admin/blog, /admin/media, /admin/community, /admin/board | PARTIAL | Server Actions and board bridge in section 4 | Verify each mutation with real founder and denied accounts |
| Schema and grants | supabase/migrations, supabase/tests, ops/migrations/check_history_alignment.py | BROKEN | Strict migration alignment failed, see also docs/release/SUPABASE_MIGRATION_DRIFT_20261114.md | Reconcile each history entry and run isolated restore and RLS tests |
| Versioned recipe catalogue | 20261105090000_recipe_catalog_v1.sql, 20261105091000_recipe_catalog_publisher.sql in supabase/migrations | MISSING-TARGET | Required live relations absent on read-only inspection | Rehearse additive recovery and require approval |
| Shopper safety | backend/src/domain/retailLabels.ts, backend/src/domain/safety.ts | PARTIAL | Empty REVIEWED_PACK_LABELS and unverified_product_labels guard | Keep restricted recommendations blocked until pack evidence is reviewed |
| Planner and AI | backend/src/board/controller.ts, backend/src/board/guards.ts, backend/src/ai/client.ts | PARTIAL | Library and model paths, expert checks, generation cap | Verify deterministic menus, failure paths and paid usage controls separately |
| Cost control | scrapers/koshiyam_scrapers/promotion_hash.py, staged_ingestion.py, backend/src/observability.ts | PARTIAL | promotion_parse_cache and ai_usage contracts | Test repeated runs, same content, version change, cost and logging failure |
| Retail pipeline | scrapers/koshiyam_scrapers/run.py, pipeline.py, sources/kzp.py, sources/kaufland.py, sources/billa.py | PARTIAL | Official KZP read-only exercise succeeded while current stored coverage did not match | Restore scheduled ingestion, mapping, provenance and freshness |
| Other ingestion | sources/deals.py, sources/trista.py under scrapers/koshiyam_scrapers, supabase/functions/tinyfish-ingest/index.ts | PARTIAL | Code present, live Edge registration for tinyfish-ingest [UNCONFIRMED — VERIFY] | Check actual scheduling, source rights and dry runs before writes |
| Free access | backend/api/billing/checkout.ts, backend/src/planner/quota.ts | PARTIAL | Authenticated checkout intentionally returns 410, ten attempts in a rolling day for ordinary accounts | Verify client copy and enforce limits with QA accounts |
| Legacy subscriptions | /api/billing/portal, /api/billing/cancel, /api/billing/return, supabase/functions/stripe-webhook/index.ts | PARTIAL | Existing portal, cancellation, signed events and stripe_events ledger | Validate replay, transient storage failures, refunds and resulting access in Stripe test mode |
| Android and Room | android/app/src/main/java/bg/koshiyam/app, /api/version, /api/catalog/manifest, /api/catalog/changes, /api/catalog/version | PARTIAL | Published APK and version metadata checked separately from candidate | Build, install, upgrade, pair, verify pending edits, revoke and recover |
| CI and scheduled jobs | .github/workflows/ci.yml, operations-swarm.yml, scrapers.yml | BROKEN | [Operations run](https://github.com/beezelbutt94/App/actions/runs/50584934290), [scrapers](https://github.com/beezelbutt94/App/actions/runs/50581827804), [CI](https://github.com/beezelbutt94/App/actions/runs/50534183910) | Establish why jobs never received a runner before any rerun |
| Hosting | web/vercel.json, backend/vercel.json, web/next.config.ts | PARTIAL | Vercel served main. No matching Cloudflare zone or Railway project was visible | Check isolated routing and credentials. Do not change DNS speculatively |
| Legal and pricing | web/lib/legal.ts, web/content/legal/{bg,en} | PLACEHOLDER | 28 unresolved occurrences in eight documents | Confirm company details and effective date, resolve legacy copy and rerun checks |

### Existing admin views and commands

All dashboard operations use the existing server checks. The host is admin.koshiyam.app and the code paths are under web/app/(admin)/admin. No separate mobile or anonymous administrator interface is authorized.

| View | Existing reads, filters and actions | Files or contracts |
|---|---|---|
| Login and session | Provider, callback, sign-out, founder check and live grant | auth/provider/route.ts, auth/callback/route.ts, sign-out/route.ts, web/lib/adminAccess.ts, web/lib/admin.ts |
| Dashboard | MRR and app metrics, scraper health over 7 days, top 20 AI costs over 30 days, grouped errors, infrastructure and table sizes, tickets by tag, quarantined prices, missing-store requests, failed Stripe events | page.tsx, web/lib/dashboard.ts, backend/src/adminApi.ts |
| Resolutions | resolve_errors by fingerprint, resolve_ticket by ID and note, resolve_store_request by ID with added or rejected | POST /api/health?admin=action, app_errors, support_tickets, store_requests |
| People | Search and page, existing role, block and subscription data. block_user, unblock_user, grant_role and revoke_role for tester or moderator | people/page.tsx, backend/src/adminApi.ts, revoke_user_sessions |
| Finance | From and to dates, selected period, year to date and all time, category/vendor breakdown, entries, tax and exchange settings, recent audit. add_finance_entry, delete_finance_entry for manual rows, set_finance_settings | finance/page.tsx, backend/src/adminFinance.ts, backend/src/adminApi.ts |
| Catalogue | Text, chain, category, special category and page. Local favourites, comparison of up to four items, candidate list, chain progress and dependencies | catalog/CatalogWorkspace.tsx, web/lib/catalogData.ts, web/lib/catalogModel.ts |
| Blog | Review, published, withdrawn, language pair, coverage, source links, topic queue and status action | blog/page.tsx, blog/actions.ts |
| Community | Pending posts and replies, open reports, moderation and report closure | community/page.tsx, community/actions.ts |
| Media | New video or brochure form and status management | media/page.tsx, media/actions.ts |
| Expert Board | Operational metrics, quarantined prices, usage, briefings, trend drafts, review queue and decisions | board/page.tsx, web/lib/board.ts, backend/src/board/admin.ts, GET/POST /api/health?admin=board |

### Explicit exclusions

- No standalone plans purchase route, separate game for “Познай храната”, additional English application tree or independent news editor was found in the route index. Food knowledge and maintenance are blog sections. The current checkout closure is intentional.
- No new admin CRUD for recipes, ingredients, promotions, subscriptions or entitlement overrides. Catalog Control reads data and holds work lists locally. Tester and moderator roles do not confer founder access.
- No automated user impersonation, forum seeding, direct blog insertion, Board-to-blog bridge, guest publish endpoint, new service role or invented CMS. No unverified release, discount, health, allergen or availability claims.
- The [15 December decision in issue 159](https://github.com/beezelbutt94/App/issues/159#issuecomment-7746352317) describes a recipe-first flow. Replacing the deployed budget and store contracts requires a product decision. The candidate retains those contracts.

## 2. Master checklist

Each line stays open until its acceptance result is recorded. Candidate means a change exists for review. Only the verified subchecks listed in section 5 have passed. Work through blockers before enabling dependent workflows.

### First remote verification · c817010c89

[CircleCI verify](https://app.circleci.com/workflow/822ac064-df80-4603-888e-54016c5c49b3) reported five passing jobs and four failed jobs. The similarly named status contexts from two auxiliary workflows do not override the verify workflow.

| Check on the first assembled candidate | Result |
|---|---|
| ops-integrity, production-anonymous-auth, signed-apk-integrity | Passed. The existing APK integrity result covers the published binary |
| android-compile, android-release-quality | Passed. See .circleci/config.yml for the build, release unit test and lint commands. No device claim |
| web-quality, backend-contract, scrapers-quality, database-quality | Failed. The check summary provides job names only. Check the first failing step of each in CircleCI. The database job also runs the scraper tests |
| Vercel API Preview | Build succeeded including tsc -p tsconfig.json --noEmit. Service authentication remains unverified |
| Vercel web Preview | Rejected an unmatched Preview configuration in web/lib/deployment.ts. Candidate follow-up pairs only the branch's exact Vercel API alias with the existing QA database origin and validates the public key format |
| Supabase Preview | Automatic branch skipped. The existing isolated project did not respond to a read-only SQL request |

The results in this table supersede local execution gaps in section 5 for this specific SHA. Recheck all gates on the final branch head. The existing QA service credential and cron and Board secrets must be set through approved Preview secret handling only. Do not copy production keys.

### P0 — Launch blockers

| ID and target | Change or action | Dependencies | Done When |
|---|---|---|---|
| 01 · .github/workflows/ci.yml, operations-swarm.yml, scrapers.yml, runner-diagnostic.yml | Identify runner, billing, policy or quota failure from job annotations. Keep checks and spending limits | GitHub owner access to Actions and Billing | Diagnostic receives a runner, CI jobs finish on the candidate and an operations observation records a result |
| 02 · web/lib/deployment.ts, web/next.config.ts, backend/src/env.ts, web and backend .env.example | Candidate rejects mixed Preview targets. Match Vercel projects, public credentials and isolated database | Reachable isolated QA and secrets in each service | Valid pair builds, wrong or absent settings fail clearly, Preview has no live writes |
| 03 · supabase/migrations, ops/migrations/check_history_alignment.py | Compare schema objects, grants, checksums and history. Rehearse the two catalogue migrations separately using existing recovery documentation | DBA review, isolated PostGIS, protected backup and restore, approval window | All 12 relations, required grants, idempotent rehearsal, isolation and rollback proven, strict audit reconciled |
| 04 · supabase/tests/recipe_catalog_security.sql, founder_roles_finance.sql, device_pairing_cards.sql, backend/src/adminAuth.ts | Check all effective RPC grants, denied user isolation, revoked sessions and founder bypass attempts | 02–03, two non-owner accounts and founder QA | Anonymous and cross-account requests denied, valid founder operations audited, revocation effective immediately |
| 05 · backend/src/domain/retailLabels.ts, backend/src/planner/data.ts, scrapers/koshiyam_scrapers/matcher.py | Candidate quarantines suspect mappings. Preserve label hold, require reviewed SKU and pack data | Verified labels, safety reviewer and isolated menus | Incorrect mixed foods never accepted, unknown evidence remains blocked on generate and swap |
| 06 · .github/workflows/kzp-prices.yml, scrapers.yml, scrapers/koshiyam_scrapers/run.py, normalize.py, staged_ingestion.py | Candidate tightens source, writer, unit and date checks. Restore a controlled ingest per authorized chain | 01–04, limited writer credential and retailer permissions | Official feeds reconcile by chain, validity, currency, unit and region. No stale offers shown as current |
| 07 · web/app/(bg)/app/auth, web/components/AccountSettings.tsx, backend/api/auth/signup.ts, backend/api/account/delete.ts | Test signup to confirmation and login, Google, renewal, recovery, logout and deletion | 02–04, QA OAuth redirects and inbox | Unconfirmed, expired and revoked sessions fail, deletion clears local data, subsequent reload stays signed out |
| 08 · backend/api/plan/generate.ts, backend/api/menus/swap.ts, web/app/(bg)/app/api | Verify ten complete generations, swaps, errors and lists with actual stored QA ingredients | 02–07 and issue 159 scope | Two adults and two children at EUR 300, tighter budgets, exclusions and out-of-stock cases produce coherent meals or explicit rejection. Verify quantities and repeated meals |
| 09 · supabase/functions/stripe-webhook/index.ts, backend/api/billing, backend/test/stripe-webhook.test.ts | Candidate propagates persistence errors. Verify endpoint, raw signature, duplicate delivery, refund and access in test mode | Matching Stripe test account and isolated endpoint secrets | Bad signature rejected, transient errors retried, replay changes access once, checkout remains closed |
| 10 · web/content/legal/{bg,en}, web/lib/legal.ts, android/app/src/main/res | Candidate clarifies past purchases. Confirm the remaining 28 fields and company record | Owner-supplied contacts, date, DPO applicability, copy review | All eight files have zero unresolved fields, both languages and legacy Android agree with actual access |
| 11 · web/vercel.json, backend/vercel.json, web/next.config.ts, docs/RELEASE_ACCEPTANCE.md | Check aliases, certificates, redirects, caching, auth protection, API response and rollback | 01–10, designated QA deployments and owner approval before rollout | Exact revisions and deployment IDs recorded, no private cache leakage, recovery rehearsed, owner sign-off recorded |

### P1 — Existing functions and sync

| ID and target | Change or action | Dependencies | Done When |
|---|---|---|---|
| 12 · web/app/(bg)/app/preferences/actions.ts, /app/api/preferences, /app/api/stores | Check onboarding, household and stock edits, missing location permissions and store alternatives | 02–04, 06–07 | Changes round-trip, denied permission has a visible fallback, units and exclusions survive reload |
| 13 · web/app/(bg)/app/recipes/actions.ts, cards/actions.ts, /app/menus/[id]/export | Verify imports, pins, personal quota, delete, card barcodes and exports | 04, 07–08 | Owner sees correct content, other user denied, malformed input rejected and empty state shown |
| 14 · web/lib/offlineDb.ts, web/lib/shoppingClient.ts, web/components/OfflineSync.tsx, web/public/offline.html | Candidate separates concurrent accounts and acknowledges confirmed ticks only. Check PWA data lifecycle | 07–08, installed device | Airplane-mode edit, reconnect, failed batch, account switch, sign-out and rapid second edit preserve only authorized state |
| 15 · android/app/src/main/java/bg/koshiyam/app/data, work/Workers.kt, ui/screens | Candidate retains unsent Room edits and reschedules work on pairing. Test signed upgrade and lifecycle | 02–04, 07–09, SDK, emulator and real device | Debug and release gates, Room migration, QR, process restart, report issue, card wallet, legacy cancellation and all 13 APK checks recorded |
| 16 · web/app/(admin)/admin and backend/src/adminApi.ts | Exercise every view/action in section 1, missing rows, malformed dates, outages, confirmation and audit | 02–04 and founder login | Correct counters match source, stale action fails, audit details exclude ticket text, denied requests cause no writes |
| 17 · web/lib/blog.ts, web/lib/brochures.ts, web/app/(bg)/media, forum and admin actions | Candidate checks publication state and dates. Verify links, translation pairs, moderation, feed withdrawal and reported content | 04, 07, 16 | Hidden, expired, future and withdrawn material excluded as applicable, outages distinguishable from legitimate empty states |
| 18 · backend/src/board/controller.ts, backend/src/ai/client.ts, scrapers/koshiyam_scrapers/promotion_hash.py, backend/src/observability.ts | Verify caps, duplicate inputs, parsing versions, paid fallback configuration and provider error handling | 04–06, 08 and agreed spend ceiling | Library-only test makes zero paid calls. Separate model tests demonstrate bounded use and matching usage entries before opt-in |
| 19 · backend/vercel.json, backend/src/catalogApi.ts, android/app/src/main/java/bg/koshiyam/app/data/CatalogSyncRepository.kt | Verify manifest, versions, incremental changes, stale cursors and rollback | 03–04, 15 | Versioned mobile and backend data agree across cold start, delta, interrupted download and expiry |

### P2 — Codebase and verification

| ID and target | Change or action | Dependencies | Done When |
|---|---|---|---|
| 20 · AGENTS.md, backend/.env.example, web/.env.example, scrapers/.env.example | Candidate documents boundaries and empty configuration templates. Check every consumed variable against deployment scopes | Service inventory and 02 | Required variables fail early, optional integrations disabled safely, no secret values in Git |
| 21 · .github/workflows/ci.yml, web/package.json, backend/package.json, scrapers/pyproject.toml and android | Candidate aligns Node and adds checks. Run full suites, check format and strict validation | 01–04, online executor | All commands in section 5 have exit codes, no skipped required gate. No JS lint script was present |
| 22 · web/lib, backend/src, scrapers/koshiyam_scrapers, android/app/src/main | Review stale references, repeated code, unused dependencies and assets only after consumer checks. Preserve independent Vercel import boundaries | 21, usage traces and regression coverage | Every removal has reference and build evidence. Mirrored brochure allowlists still match |
| 23 · docs/release and .github/workflows | Reconcile running scheduler, dry-run instructions and release evidence | 01–22 | Record approved commit, deployment IDs, dated checks, recovery and release decision without credentials |

### P3 — Existing admin automation

| ID and target | Change or action | Dependencies | Done When |
|---|---|---|---|
| 24 · backend/src/board/brochureDraft.ts, backend/src/board/admin.ts | Candidate derives at most one Bulgarian review draft from current approved evidence | 16–18 and current media_library input | Read-only preview passes, stale and forged evidence rejected, no paid calls or public post |
| 25 · backend/api/cron/normalize.ts, backend/vercel.json, backend/test/boardSchedule.test.ts | Verify disable, default dry-run, quota, retries and identity under concurrency in QA | 02–04, 24 and cron credential | One pending ID across retries, approver can reject or approve once, application errors visible |
| 26 · backend/scripts/blog/run.ts, backend/scripts/brochures/run.ts, .github/workflows/blog-agent.yml and brochures.yml | Candidate removes direct article and media writes from those jobs. Keep discovery read-only and manual | 16–17 and owner review of resulting manual intake | Neither workflow has a publishing credential. Existing media and blog status actions still function |
| 27 · web/app/(admin)/admin/board/page.tsx, blog/actions.ts, media/actions.ts | Keep unsupported publication channels disabled | Existing admin contract only | No invented target, unreviewed content or unaudited public submission |

## 3. Specific reconciliation evidence

The two catalogue migrations define `recipes`, `recipe_versions`, `recipe_ingredients`, `recipe_steps`, `recipe_nutrition`, `ingredient_measure_conversions`, `product_ingredient_match_candidates`, `product_label_evidence`, `recipe_catalog_control`, `recipe_catalog_changes`, `recipe_version_approvals` and `recipe_catalog_retirements`. Use docs/release/ISSUE_182_PRIVATE_PRODUCTION_BACKUP_RUNBOOK.md and docs/release/ISSUE_182_RECIPE_CATALOG_STAGING_20261107.md. Never upload real backups to this repository. Do not repair migration history from timestamp counts alone.

Legal field inventory for both web/content/legal/bg and web/content/legal/en, using candidate line numbers and web/lib/legal.ts. There are 14 occurrences per language. The demonstration of square brackets in the terms is ordinary text.

| File | Line numbers and missing values |
|---|---|
| terms-of-service.md | 3 effective date, 9 support mailbox and phone, 74 and 76 support mailbox |
| privacy-policy.md | 3 effective date, 5 privacy mailbox and conditional data protection officer wording, 44 privacy mailbox |
| eula.md | 3 effective date, 43 support mailbox |
| refund-and-cancellation-policy.md | 3 effective date, 9 and 26 support mailbox. Baseline contact lines were 7 and 24 |
| health-and-allergy-disclaimer.md | No recognized bracket field |

Company registration and address are populated in source and need owner review. No unresolved VAT field was identified. Keep prior transactions and cancellations separate from offers to new users.

## 4. Admin-only automation and topic matrix

| Current feature and source | Existing receiver and fields | Public effect | Decision |
|---|---|---|---|
| A current, published official brochure in media_library | createMarketingDraft in backend/src/board/admin.ts. board_content_drafts uses id, title, body, sources, status, cost_status, costing, prompt_version and default kind cmo | No public consumer. The draft links to /broshuri and the individual issue | **Candidate automation** for one Bulgarian guide to checking one current edition. Default is dry-run |
| Existing Board trend and operations functions | draftTrend and analyseOperations invoke draft_trend and analyse_operations. review invokes review_draft with id and decision | approved or rejected updates the pending decision only | Keep manual. These existing model paths are separate from the zero-spend job |
| Real videos and brochures | submitEditorialAsset takes kind, title, description, source_label, source_url, valid_from, valid_to. moderateEditorialAsset takes id and status. media_library starts as draft | Founder can publish, archive or return to draft in /admin/media. /media shows publications, /broshuri and /en/brochures consume eligible editions | Form requires a logged-in founder. No supported unattended service submission. Discovery prints form fields for review only |
| Existing bilingual blog entries, including food, tricks and maintenance | setBlogStatus takes translation_key, status and back. founder_set_blog_status acts on the translation pair in blog_posts. blog_topics is viewed only | /blog, /en/blog, details and feeds consume published posts | **Blocked** for new topics, article body editing or creation. No corresponding admin action |
| Existing posts, replies and reports | moderateCommunity takes table, id, status. hideReportedContent takes report_id. forum_posts, forum_replies and forum_reports | Publish or hide member content, review or dismiss a report. /forum and /forum/[id] | **Blocked** for automatic creation. Member actions are outside the admin-only scope |
| Tips, guides, changelog, recipes, catalogue and other suggested categories | web/lib/editorial.ts, web/app/(bg)/guides, web/app/(admin)/admin/catalog | No founder text submission was identified for these destinations | **Blocked**. No substitute writer, scraped medical guidance or invented discount |

### Schedule and controls

1. Keep BOARD_CMO_SCHEDULED unset or set to 0 until the isolated environment is available. The existing Vercel schedule in backend/vercel.json requests GET /api/cron/normalize?job=board on Mondays at 08:30 UTC. The separate daily normalization job has its own AI_NORMALIZATION_ENABLED switch.
2. On the isolated API target only, configure its existing server database key and CRON_SECRET. The dashboard also needs the same BOARD_BRIDGE_SECRET on its web and backend sides. Never put either secret in a public variable. BOARD_CMO_SCHEDULED=1 with BOARD_CMO_DRY_RUN=1 is read-only for drafts and quota. Omission of the latter also selects dry-run. Changes to Vercel environment settings require a corresponding deployment.
3. For an isolated manual rehearsal invoke that same GET with the existing server-side bearer credential. Check the hostname and database before triggering. No schedule trigger button exists in the founder UI. The manual trend button can use providers and does not trigger this job.
4. Only after a successful rehearsal may BOARD_CMO_DRY_RUN=0 be tested on isolated QA. A run considers at most 200 published, in-date rows ordered by start date then URL. It selects the first eligible issue. If this issue already exists, the run returns duplicate. Repetition never moves on to another issue during a retry. There is no guarantee of covering every edition.
5. The source must have a valid date pair, a current Sofia window, expected evidence text, an allowed official issue URL and matching retailer label. Copy comes exclusively from fixed Bulgarian text, validated dates and the retailer allowlist. It includes a package and allergen reminder and makes no product-safety, pricing, quality, health or stock assurance. No model or search provider is called on this branch. Per-run and monthly AI spend for this branch are zero. No synthetic ai_usage row is written.
6. The versioned five-part SHA-256 identity follows the tuple format in scrapers/koshiyam_scrapers/promotion_hash.py. It uses the official canonical issue key, dates and locale, with a separate version for draft generation. It does not consume promotion_parse_cache. The stable UUID primary key prevents overwriting prior decisions. The existing board_claim_cmo_run slot bounds submissions. Transient insert results get up to three attempts with one and two seconds of delay. A duplicate-key response is a duplicate. An exhausted slot returns 429. If a submission fails after a slot claim, the claim can remain consumed.
7. Monitor the API runtime logs for dry_run, duplicate, no_verified_issue or queued_for_admin_review, and the dashboard for app_errors and pending Board entries. Verify the source is still current before review. No UI for every successful skip, scoped draft-only service role or Board-to-article conversion exists. The existing cron calls the shared privileged Board function. Confirm this trust boundary in QA before activation. Stop the job with BOARD_CMO_SCHEDULED=0 and recheck the disabled response.
8. The manual read-only checks from backend are `npx --no-install tsx scripts/blog/run.ts seed --dry-run` and `npx --no-install tsx scripts/brochures/run.ts --dry-run`. Intake will depend on founder review when direct publishers stop. Until release, existing production schedules remain unchanged.

## 5. Handover evidence and remaining gates

| Check | Result and boundary |
|---|---|
| Source identity | Main commit above, baseline Git tree 381f815aea2340427d3f10515ba397df58a75c84. No production changes |
| Baseline dependencies | Web and backend npm ci --no-fund --no-audit --ignore-scripts and scraper environment setup completed before workspace disconnection |
| Feed check on baseline | python -m koshiyam_scrapers.run --kzp-only --dry-run passed all ten local floors with 741,516 offers and 176,342 current keys. No production load inferred |
| Migration check | python3 ops/migrations/check_history_alignment.py --strict --history /dev/stdin returned 1. Do not replay all migrations on a live database |
| Focused candidate logic | Isolated V8 checks using code extracted from the candidate with TypeScript syntax removed and local adapters for dependencies. Eight deployment, 19 retail, three event-ledger and four calendar cases passed. Shopping tests covered concurrent owners, coalescing, partial acknowledgements and five unsuccessful responses. Six admin resolution cases passed |
| Draft check | Eleven current public records read, seven eligible distinct IDs, ten exclusions and stable replay verified. Eight simulated Board storage states passed including duplicate, quota, 429/503 and failed read. URL adapter and database-computed hashes used. No Node/Zod, browser, cron credential or actual write tested |
| Android source | Structural scan of 33 main Kotlin sources and string references only. Compilation, signing, migration, installation, upgrade and device behavior remain unverified |
| Root, isolated runner required | python3 .github/scripts/check-secrets.py and python3 -m unittest discover -s .github/scripts |
| backend and web, separately | npm ci, npm audit --audit-level=moderate, npm run typecheck, npm test and npm run build. In backend also run npx --no-install tsx scripts/stage-recipe-catalog.ts without database credentials |
| scrapers | pip install -e '.[dev]', ruff check koshiyam_scrapers tests tools, pytest -q and repeat the read-only KZP check on this revision |
| PostgreSQL | Run .github/workflows/ci.yml database steps on disposable PostGIS 17, including clean replay, deferred catalogue recovery, supabase/tests and synthetic restore. A production recovery rehearsal requires a protected private environment |
| Android | In android run ./gradlew :app:testDebugUnitTest :app:assembleDebug --no-daemon and ./gradlew :app:testReleaseUnitTest :app:lintRelease :app:assembleRelease --no-daemon. Follow .github/workflows/android-room-emulator.yml and docs/APK_PUBLICATION.md |
| End-to-end | Two signed-in test profiles and founder, installed PWA and real Android devices, isolated Stripe test event and replay, timed job and dashboard log visibility still required |

The full candidate checks in the last six rows are **[UNCONFIRMED — VERIFY]**. The execution workspace went offline before those checks. A successful focused check cannot close a build, live test or release gate. Do not promote the candidate, publish an APK, enable automatic writes, change DNS or apply database changes from this report.

## 6. Route index

The following lists come from the pinned tree. A path is evidence of a declared surface only. Dynamic legal slugs in web/lib/legal.ts are terms, privacy, eula, refund and disclaimer in both languages. Additional Next metadata modules are web/app/manifest.ts, web/app/robots.ts and web/app/sitemap.ts.


| Path | Source |
|---|---|
| `/admin/auth/callback` | `web/app/(admin)/admin/auth/callback/route.ts` |
| `/admin/auth/provider` | `web/app/(admin)/admin/auth/provider/route.ts` |
| `/admin/blog` | `web/app/(admin)/admin/blog/page.tsx` |
| `/admin/board` | `web/app/(admin)/admin/board/page.tsx` |
| `/admin/catalog` | `web/app/(admin)/admin/catalog/page.tsx` |
| `/admin/community` | `web/app/(admin)/admin/community/page.tsx` |
| `/admin/finance` | `web/app/(admin)/admin/finance/page.tsx` |
| `/admin/login` | `web/app/(admin)/admin/login/page.tsx` |
| `/admin/media` | `web/app/(admin)/admin/media/page.tsx` |
| `/admin` | `web/app/(admin)/admin/page.tsx` |
| `/admin/people` | `web/app/(admin)/admin/people/page.tsx` |
| `/admin/sign-out` | `web/app/(admin)/admin/sign-out/route.ts` |
| `/[doc]` | `web/app/(bg)/[doc]/page.tsx` |
| `/app/account` | `web/app/(bg)/app/account/page.tsx` |
| `/app/api/account` | `web/app/(bg)/app/api/account/route.ts` |
| `/app/api/generate` | `web/app/(bg)/app/api/generate/route.ts` |
| `/app/api/generation-status` | `web/app/(bg)/app/api/generation-status/route.ts` |
| `/app/api/grocery-check` | `web/app/(bg)/app/api/grocery-check/route.ts` |
| `/app/api/offline-snapshot` | `web/app/(bg)/app/api/offline-snapshot/route.ts` |
| `/app/api/pair` | `web/app/(bg)/app/api/pair/route.ts` |
| `/app/api/preferences` | `web/app/(bg)/app/api/preferences/route.ts` |
| `/app/api/recipes/import` | `web/app/(bg)/app/api/recipes/import/route.ts` |
| `/app/api/stores` | `web/app/(bg)/app/api/stores/route.ts` |
| `/app/api/swap` | `web/app/(bg)/app/api/swap/route.ts` |
| `/app/auth/callback` | `web/app/(bg)/app/auth/callback/route.ts` |
| `/app/auth/provider` | `web/app/(bg)/app/auth/provider/route.ts` |
| `/app/cards/[id]/barcode` | `web/app/(bg)/app/cards/[id]/barcode/route.ts` |
| `/app/cards` | `web/app/(bg)/app/cards/page.tsx` |
| `/app/login` | `web/app/(bg)/app/login/page.tsx` |
| `/app/menus/[id]/export` | `web/app/(bg)/app/menus/[id]/export/route.ts` |
| `/app/menus/[id]` | `web/app/(bg)/app/menus/[id]/page.tsx` |
| `/app/menus` | `web/app/(bg)/app/menus/page.tsx` |
| `/app/onboarding` | `web/app/(bg)/app/onboarding/page.tsx` |
| `/app` | `web/app/(bg)/app/page.tsx` |
| `/app/password-reset` | `web/app/(bg)/app/password-reset/page.tsx` |
| `/app/preferences` | `web/app/(bg)/app/preferences/page.tsx` |
| `/app/recipes` | `web/app/(bg)/app/recipes/page.tsx` |
| `/app/shopping` | `web/app/(bg)/app/shopping/page.tsx` |
| `/app/sign-out` | `web/app/(bg)/app/sign-out/route.ts` |
| `/app/signup` | `web/app/(bg)/app/signup/page.tsx` |
| `/blog/[slug]` | `web/app/(bg)/blog/[slug]/page.tsx` |
| `/blog/feed.xml` | `web/app/(bg)/blog/feed.xml/route.ts` |
| `/blog` | `web/app/(bg)/blog/page.tsx` |
| `/broshuri` | `web/app/(bg)/broshuri/page.tsx` |
| `/changelog` | `web/app/(bg)/changelog/page.tsx` |
| `/download` | `web/app/(bg)/download/page.tsx` |
| `/forum/[id]` | `web/app/(bg)/forum/[id]/page.tsx` |
| `/forum` | `web/app/(bg)/forum/page.tsx` |
| `/guides` | `web/app/(bg)/guides/page.tsx` |
| `/guides/sedmichno-menyu-za-semeystvo` | `web/app/(bg)/guides/sedmichno-menyu-za-semeystvo/page.tsx` |
| `/help` | `web/app/(bg)/help/page.tsx` |
| `/media` | `web/app/(bg)/media/page.tsx` |
| `/offline` | `web/app/(bg)/offline/page.tsx` |
| `/` | `web/app/(bg)/page.tsx` |
| `/tips/[slug]` | `web/app/(bg)/tips/[slug]/page.tsx` |
| `/tips` | `web/app/(bg)/tips/page.tsx` |
| `/en/[doc]` | `web/app/(en)/en/[doc]/page.tsx` |
| `/en/app/login` | `web/app/(en)/en/app/login/page.tsx` |
| `/en/app/password-reset` | `web/app/(en)/en/app/password-reset/page.tsx` |
| `/en/app/signup` | `web/app/(en)/en/app/signup/page.tsx` |
| `/en/blog/[slug]` | `web/app/(en)/en/blog/[slug]/page.tsx` |
| `/en/blog/feed.xml` | `web/app/(en)/en/blog/feed.xml/route.ts` |
| `/en/blog` | `web/app/(en)/en/blog/page.tsx` |
| `/en/brochures` | `web/app/(en)/en/brochures/page.tsx` |
| `/en/download` | `web/app/(en)/en/download/page.tsx` |
| `/en/guides` | `web/app/(en)/en/guides/page.tsx` |
| `/en/guides/weekly-meal-plan-for-four` | `web/app/(en)/en/guides/weekly-meal-plan-for-four/page.tsx` |
| `/en/help` | `web/app/(en)/en/help/page.tsx` |
| `/en` | `web/app/(en)/en/page.tsx` |
| `/api/account/delete` | `backend/api/account/delete.ts` |
| `/api/auth/signup` | `backend/api/auth/signup.ts` |
| `/api/billing/cancel` | `backend/api/billing/cancel.ts` |
| `/api/billing/checkout` | `backend/api/billing/checkout.ts` |
| `/api/billing/portal` | `backend/api/billing/portal.ts` |
| `/api/billing/return` | `backend/api/billing/return.ts` |
| `/api/cron/normalize` | `backend/api/cron/normalize.ts` |
| `/api/health` | `backend/api/health.ts` |
| `/api/menus/swap` | `backend/api/menus/swap.ts` |
| `/api/plan/generate` | `backend/api/plan/generate.ts` |
| `/api/products/promotions` | `backend/api/products/promotions.ts` |
| `/api/products/search-online` | `backend/api/products/search-online.ts` |
| `/api/stores/match` | `backend/vercel.json → /api/health?operation=store_match` |
| `/api/version` | `backend/vercel.json → /api/health?version=1` |
| `/api/catalog/manifest` | `backend/vercel.json → /api/health?operation=catalog_manifest` |
| `/api/catalog/changes` | `backend/vercel.json → /api/health?operation=catalog_changes` |
| `/api/catalog/version` | `backend/vercel.json → /api/health?operation=catalog_version` |
| `/api/auth/pair` | `backend/vercel.json → /api/health?operation=device_pair` |

## 7. Candidate file manifest

- `.github/workflows/blog-agent.yml`
- `.github/workflows/brochures.yml`
- `.github/workflows/ci.yml`
- `.github/workflows/scrapers.yml`
- `AGENTS.md`
- `android/app/src/androidTest/java/bg/koshiyam/app/data/local/RecipeCatalogRoomUpgradeTest.kt`
- `android/app/src/main/java/bg/koshiyam/app/KoShiYamApp.kt`
- `android/app/src/main/java/bg/koshiyam/app/MainActivity.kt`
- `android/app/src/main/java/bg/koshiyam/app/data/Repositories.kt`
- `android/app/src/main/java/bg/koshiyam/app/data/local/LocalStore.kt`
- `android/app/src/main/java/bg/koshiyam/app/data/remote/Models.kt`
- `android/app/src/main/java/bg/koshiyam/app/ui/screens/MenuScreen.kt`
- `android/app/src/main/java/bg/koshiyam/app/ui/screens/PairingScreen.kt`
- `android/app/src/main/java/bg/koshiyam/app/ui/screens/PremiumScreen.kt`
- `android/app/src/main/java/bg/koshiyam/app/ui/screens/SettingsScreen.kt`
- `android/app/src/main/res/values-bg/strings.xml`
- `android/app/src/main/res/values/strings.xml`
- `backend/.env.example`
- `backend/api/cron/normalize.ts`
- `backend/scripts/blog/run.ts`
- `backend/scripts/brochures/run.ts`
- `backend/src/adminApi.ts`
- `backend/src/board/admin.ts`
- `backend/src/board/brochureDraft.ts`
- `backend/src/env.ts`
- `backend/src/observability.ts`
- `backend/src/planner/data.retail-offers.test.ts`
- `backend/src/planner/data.ts`
- `backend/test/boardSchedule.test.ts`
- `backend/test/brochureDraft.test.ts`
- `backend/test/env.test.ts`
- `backend/test/founderAdmin.test.ts`
- `backend/test/logDelivery.test.ts`
- `backend/test/normalizeCron.test.ts`
- `backend/test/stripe-webhook.test.ts`
- `docs/release/LAUNCH_VERIFICATION_20261220.md`
- `scrapers/.env.example`
- `scrapers/koshiyam_scrapers/matcher.py`
- `scrapers/koshiyam_scrapers/normalize.py`
- `scrapers/koshiyam_scrapers/pipeline.py`
- `scrapers/koshiyam_scrapers/run.py`
- `scrapers/koshiyam_scrapers/sources/billa.py`
- `scrapers/koshiyam_scrapers/staged_ingestion.py`
- `scrapers/tests/test_ingestion_boundary.py`
- `scrapers/tests/test_matcher.py`
- `scrapers/tests/test_normalize.py`
- `scrapers/tests/test_retailers.py`
- `supabase/functions/stripe-webhook/index.ts`
- `web/.env.example`
- `web/app/(admin)/admin/blog/actions.ts`
- `web/app/(admin)/admin/blog/page.tsx`
- `web/app/(admin)/admin/catalog/page.tsx`
- `web/app/(admin)/admin/community/actions.ts`
- `web/app/(admin)/admin/media/actions.ts`
- `web/app/(admin)/admin/page.tsx`
- `web/app/(admin)/admin/people/page.tsx`
- `web/app/(bg)/app/api/account/route.ts`
- `web/app/(bg)/app/api/generate/route.ts`
- `web/app/(bg)/app/api/grocery-check/route.ts`
- `web/app/(bg)/app/api/offline-snapshot/route.ts`
- `web/app/(bg)/app/api/pair/route.ts`
- `web/app/(bg)/app/api/stores/route.ts`
- `web/app/(bg)/app/api/swap/route.ts`
- `web/app/(bg)/app/sign-out/route.ts`
- `web/app/(bg)/media/page.tsx`
- `web/components/AccountSettings.tsx`
- `web/components/AuthNav.tsx`
- `web/components/GettingStarted.tsx`
- `web/components/OfflineSignOut.tsx`
- `web/components/OfflineSync.tsx`
- `web/components/PasswordResetForm.tsx`
- `web/components/PwaRegister.tsx`
- `web/content/legal/bg/refund-and-cancellation-policy.md`
- `web/content/legal/en/refund-and-cancellation-policy.md`
- `web/lib/blog.ts`
- `web/lib/board.ts`
- `web/lib/brochures.ts`
- `web/lib/dashboard.ts`
- `web/lib/deployment.ts`
- `web/lib/founderAdmin.ts`
- `web/lib/offlineDb.ts`
- `web/lib/shoppingClient.ts`
- `web/lib/userApi.ts`
- `web/next.config.ts`
- `web/test/blogTabs.test.ts`
- `web/test/brochures.test.ts`
- `web/test/deployment.test.ts`
- `web/test/groceryCheckRoute.test.ts`
- `web/test/offlineAcknowledgement.test.ts`
- `web/test/signOutClearsDevice.test.ts`

# КоШиЯм (working title "BudgetBite / SmartPlate") — master tracker

Read this first when resuming work. One line per requirement from the owner's directives, updated as
work lands. Status:

- `[x]` done and on `main` (or in the open PR named on the line)
- `[~]` partly done; the line says what is missing
- `[ ]` open, nothing blocks it
- `[!]` blocked on the owner: an account, a key or a decision only they can provide
- `[-]` declined, with the reason

How work is run (owner's directive): keep going without asking between steps; stop only for a production
key or a blocker nobody in this repo can remove; production code only (no mocks, placeholders or dummy
endpoints); fix failing builds from their logs; tick this file as items land.

Every new app version also goes on the website: bump `versionCode`/`versionName`
(`android/app/build.gradle.kts`), `LATEST` (`backend/src/version.ts`) and `APK_VERSION`/`APK_SIZE_MB`
(`web/lib/download.ts`), sign with the same key as the previous APK, and replace
`web/public/download/koshiyam.apk`. Keep the certificate pins alive: if `pin-set expiration` in
`network_security_config.xml` is less than a year away, move it a year ahead (the daily "Certificate pins"
workflow checks the live chain and fails 60 days before it expires).

## 4 November 2026 — integrated security and production-menu fixes

- [x] Combined the exact refreshed heads of PR #92, #93 and #96 on verify/combined-app-fixes-20261104.
  Preserved all progress sections when resolving documentation conflicts. All 302 combined backend tests,
  TypeScript checks and the 380-file secret scan pass. Subsequent main merge changes only CI; application,
  database and scraper Git tree hashes remain identical to the tested combination.
- [x] Independently verified Vercel production web/API source e217928 after another worker merged #89.
  Current environment metadata confirms server credentials are sensitive and production-only; no decrypted
  values were requested. Live landing, API health/version and APK manifest routes return 200.
- [~] Frozen METRO assessment: the reported EUR 300 family profile produces seven days, 21 meals,
  15 dishes and EUR 105.09 of groceries. Remaining quality findings: low-carb egg dominance and oversized
  sugar packaging; vegan/keto/milk-allergy library gaps require unverified AI fallback. A separate worker
  is adding egg limits; those changes are not in this integration.
- [!] Integration CI, exact-head merge confirmation and production retry remain pending. Hosted Auth URLs
  need the saved Supabase dashboard sign-in. Public APK remains code 13; device and billing acceptance
  remain open. See docs/INTEGRATED_FIXES_2026-11-04.md for the current verification boundary.

## 4 November 2026 — authenticated API follow-up

- [~] Extending the dashboard's existing session-revocation check to all authenticated backend app routes.
  Signature verification alone previously accepted signed-out sessions until JWT expiry. The service-only
  lookup binds verified user and session IDs; revoked/missing sessions return 401, lookup outages return
  generic 503, and forged JWTs never reach the database. No schema/grant changes or signing-key rotation.
- [~] Online product search queried preferences.store_ids, which does not exist in the hosted schema.
  It now reads preferred_store_ids and limits the provider query to the selected supported retailers.
  Seven focused assertions reproduced both defects before the fixes; all 300 backend tests and
  TypeScript checks now pass. CI/deployment remain pending.
- [!] PR #92 and #93 remain ready but unmerged; exact-head approval is still pending. The secure Supabase
  profile still has no saved sign-in. Direct Data API revocation behavior and physical APK acceptance
  remain separate limitations; do not report the complete system as passed.

## 4 November 2026 — live signup and menu persistence regression

- [x] Fresh controlled-account registration delivered its email, blocked login before confirmation, and
  allowed login afterwards. Normal-user checks rejected other-profile access, editable is_admin metadata,
  quota modification and an impossible EUR 1 budget. No paid entitlement was created.
- [~] Confirmation still redirects to localhost. Secure Supabase dashboard sign-in was opened at the
  owner's request; save/confirm that session before changing hosted Auth settings.
- [~] The EUR 300 family-menu request returned 202 then failed: mixed packed/weighed grocery inserts omitted
  sold_by_weight on packed rows, producing forbidden SQL NULLs. The shared serializer now supplies explicit
  booleans for generation and swaps. Two regressions failed before the fix; all 294 backend tests and
  TypeScript checks pass afterwards. Production retry awaits review and deployment of the fix.
  Evidence: docs/LIVE_MENU_PERSISTENCE_2026-11-04.md.

## 4 November 2026 — continuation after the expert-board merge

- [x] PR #86 was merged by the owner at `3e435404fcb82d7d0ec6337087bf051d133a9586`.
  Continued from main `328da40b7c5e3fbb1441d95630b4a0218c04e667` on `continue/platform-validation-20261104`.
  This section supersedes the earlier implementation-time blocker counts below.
- [x] Main CI run 41849536009 passes all quality jobs and signed publishing: 292 backend tests,
  37 web tests, 122 DB-backed scraper tests, full migrations/household/Shield/board SQL, Android debug/release
  checks, lint/minified assembly and APK publication checks. The account billing/startup blocker is resolved.
- [x] Main protection saved and verified via GitHub API: active exact-main ruleset 26540141, nine required
  GitHub Actions checks, strict current-branch checks, PR/stale-review/conversation requirements, zero mandatory
  approvals for the solo owner, no bypass actors, no force pushes or deletion. Accidental creation/update
  restrictions were removed and the final effective rules re-read. PR #90 is correctly BLOCKED by its failed gate.
- [~] TinyFish Actions key is present and authenticates (four start requests returned HTTP 200). Main dry run
  41851137099 then failed because TinyFish rejected all four extraction requests under its usage policy.
  No DB writes occurred; no provider-policy bypass was attempted. Keep the nightly provider in legacy mode.
- [x] Removed the scraper role's legacy provider-secret capability live (migration 20261104152337).
  Hosted checks: provider-secret EXECUTE false, Vault usage false, profile SELECT false, price INSERT true.
  New source removes RPC/direct-Vault fallback in all modes and adds a read-only configuration dispatch.
  Current local scraper suite: 133 pass / 5 DB-only skips; Ruff and workflow syntax/routing checks pass.
  Read-only Actions run 41857992002 now confirms the actual GitHub DATABASE_URL uses the restricted
  koshiyam_scraper identity and required schema; it made no writes or provider calls.
- [x] A live T Market robots.txt 403 exposed a crawler bug: denied/unavailable permission lookups were treated
  as permission. Corrected on this branch; 10 targeted tests pass (seven reproduced the defect before the fix),
  full local scraper suite 133 pass / 5 DB-only skips; Ruff passes. PR #92 migrated-DB integration passes
  all 138 scraper tests and the strengthened Shield assertions. Final native/merge checks are still running.
- [x] Fresh live HTTP smoke: 20/20 ordinary routes pass. Google provider now enabled; a completed Google login
  has not yet been accepted. Registration error redirects still reach localhost. Secure Supabase sign-in was
  opened at the owner's request; wait for the owner to save/confirm the project session before editing Auth.
- [~] Signed candidate produced in PR #90: 1.4.0+243.328da40 / code 100243, source main 328da40, SHA-256
  a261a67fa1499ecfb26a55421ad3e3b02ce21c5e29b874e8dc450ddde3e70554. Downloaded bytes match CI's verified
  metadata and the original certificate. Public APK remains 1.3.9/code 13. Acceptance is pending, so publication
  correctly fails with “Release has not been approved”; no acceptance record was fabricated.
- [!] Remaining: hosted Auth URLs/mailbox journey, real device upgrade/function tests, billing lifecycle,
  coordinated secret rotation/scoping and all candidate-specific release gates. Full launch remains HOLD.

## 3 November 2026 — verified release gates and financial isolation

- [x] PR #40 merged into main (commit `dd4a2a104efada938bbef8bc9066a290f05ad574`).
  Adds release-unit tests, Android lint, minified release compilation and a strict, default-HOLD
  signed APK acceptance record. This does **not** certify or replace the legacy website APK.
  The current launch requirements and physical-device matrix are in `docs/LAUNCH_CHECKLIST.md`.
- [~] Admin reporting must show only KoShiYam money, not aggregate charges from the shared
  Stripe account. This branch removes the optional website-wide Stripe key and cross-product gross
  KPI; app-scoped MRR, subscription and refund metrics remain from the authenticated backend.
  Restore gross-volume reporting only when charges can be securely attributed to KoShiYam.
- [~] Online product links from TinyFish are restricted to verified HTTPS retailer hosts;
  reject unexpected credentials, ports, oversized or malformed upstream results and bound
  returned text. Regressions added; merge/CI and production smoke tests still required.
- [!] P0 owner prerequisites remain: original signed-release keystore, Google OAuth/SMTP and
  redirect configuration, validated live Stripe lifecycle, main branch protection and physical
  install/upgrade acceptance. Do not claim full end-to-end readiness from CI alone.

## 3 November 2026 — expert board, full-system testing and platform containment

Active branch: `enhance/nutrition-budget-system-tests`. Source is not a production deployment.

- [x] Nutrition/basket improvements and reproducible system evidence committed as `adb672b`.
  Backend 209 tests; web 25; Android 18 debug + 18 release; scraper 99; publication 17.
  Full results and explicit live/device gaps: `docs/SYSTEM_TEST_2026-11-03.md`.
- [x] Six versioned expert prompts and typed sequential controller implemented on this branch. Deterministic safety,
  finances and permissions remain authoritative; an LLM title is not clinical certification.
- [x] Strict-carb rejection, cart-only scraps swaps and 48-hour short-life scheduling implemented.
  Unsupported replacements return constraints; no invented GI values or diabetes-treatment claim.
- [x] SQL numeric basket audit implemented; EUR source currency with explicitly converted BGN reference totals.
  Compare whole checkout packs and shelf life before bulk buying; lower €/kg alone cannot force waste.
- [~] TinyFish ingestion/search boundary, bounded runs, schema validation and prompt-injection containment
  implemented. Owner confirmed adding GitHub TINYFISH_API_KEY on 4 November; secret metadata API still returns
  403. The schedule stays explicitly in legacy mode until provider credentials and scoped DATABASE_URL are
  verified, then PRICE_INGESTION_PROVIDER=tinyfish. A manual provider override/dry run allows validation without database writes.
  Legacy direct-source commands remain for compatibility; retailer coverage is limited, not universal.
  Provider errors/empty mapped results now fail required TinyFish-only runs; optional legacy deals remain warnings.
  Six follow-up regressions pass (two exposed the original false-success bug). Final non-DB suite: 117 pass / 5 DB skips.
  Manual no-write run 41820473533 was dispatched but GitHub blocked it before startup for account billing/spending.
  Credentials remain unverified; see `docs/TINYFISH_VALIDATION_2026-11-04.md`.
- [x] CMO approval queue and CEO metrics/tripwire implemented behind verified admin grants, active-session
  checks, a signed server bridge and replay protection. No mobile grants or automatic publication.
  Current domain is `admin.koshiyam.app`; keep legacy aliases compatible during migration.
- [~] Audit connected platform configuration and reduce shared secrets/privileges. User authorized
  concern fixes and settings updates. Preserve unrelated projects, accounts and existing billing.
- [~] Integrated main through `8c48712` (PR #85), retaining security, store matching, weighed prices,
  recipe variety, catalog control and operations gates. Fresh isolated PostgreSQL/PostGIS: 37 migrations
  and household/Shield/board SQL passed. Integrated backend 290 and web 37 tests pass. The earlier full DB-backed
  scraper run passed 116 tests with zero skips; the six new provider-status cases pass in the current 117-pass/5-DB-skip run. Ruff, backend/web compilation, production web build and both npm audits pass.
  Fresh evidence and coverage limits: `docs/SYSTEM_TEST_2026-11-04.md`. PR #86 is open; final CI/device acceptance remains incomplete.
- [!] GitHub branch protection API refused writes (403). Authenticated TinyFish browser reached
  GitHub sudo re-authentication; rule was not saved. Owner authorized secure sign-in; saving the profile and protection remains pending.
- [x] Vercel TinyFish/Anthropic/cron secrets restricted to production for future deployments.
  Existing immutable preview deployments retain old secret snapshots; coordinated rotation remains open.
- [!] Google Cloud inspection found only `vertical-airway-478800-k9`, without an identifiable
  KoShiYam project. Correct app OAuth configuration could not be established.
- [x] Both new board/store-match migrations applied live; numeric audit, mobile/scraper denial and
  API store-match privilege verified. Production-only board bridge configured in web/API. Source deployment
  and authenticated board/CMO acceptance remain pending; scheduled CMO is disabled until smoke validation.
- [!] GitHub Actions cannot start because of an account billing/spending-limit error. CircleCI reports failed
  jobs; owner-authorized secure CircleCI sign-in is open, saving the separate profile remains pending. No passing duplicate status is treated as proof the failed jobs passed.
- [!] Hosted Auth still redirects invalid links to localhost; Google provider disabled. Signed APK,
  physical-device acceptance and live billing are not verified. No forensic breach clearance claimed.

## Security and registration email review — 2 November 2026

Current follow-up supersedes older access observations below. Prepared on `security/full-system-review`:

- [~] Removed the public API's automatic email confirmation and pending-account password replacement.
  Standard Supabase signup uses an isolated public-key client; Android displays the confirmation message.
  Source ready for review; merge/deployment and a signed native release remain necessary.
- [~] Dashboard privileged operations now require an `app_admins` grant tied to the verified user ID.
- [x] Controlled emails reached the owner's tagged Gmail inbox. The first test account became confirmed.
- [!] Both actual confirmation links redirect to localhost, including a request for the app redirect.
  Supabase Site URL/redirect allowlist and production SMTP must be configured; no auth-settings write tool.
- [x] Reviewed live RLS, protected profile-column privileges, sensitive RPC grants and administrator count;
  anonymous protected API calls rejected, private-data reads denied/empty. No extra admin grant found.
- [x] Scanned 138 reachable commits/891 small blobs for secret patterns; candidates are fixtures/placeholders.
  Backend/web package audits report zero vulnerabilities. This is not a complete forensic breach clearance.
- [!] Database password exposed in chat needs coordinated rotation and deployment-secret updates.
- [!] Main protection, account-level GitHub security access, migration reconciliation, fresh ingestion and
  signed APK publication remain open. GoDaddy dashboard context does not supply a controllable session.
- Detailed findings, limitations and verification: `docs/SECURITY_REVIEW_2026-11-02.md`.
- Follow-up: integrated main PRs #35–#37. Fixed the combined website build failure with a
  session-bound grant RPC, admin ban enforcement, and lost callback cookies on failure redirects.
  PR #37's Vercel checks are rate-limited; the live API still serves PR #35. The revised PR #34
  must pass fresh checks and receive approval for its new head before landing.

## 2 November 2026 — planner, recipe and market follow-up

Prepared on `fix/planner-budget-variety` after PR #25 merged (not deployed):

- Reproduced the failing €55 fixture (basket €55.88). Budget repair now compares all valid
  replacements by full pack-rounded basket cost, including reuse of already purchased packs,
  instead of screening by serving cost and considering only eight candidates.
- Wired the existing variation seed into the generation service: menu ID for reproducible
  requests, otherwise a fresh UUID. Different requests can vary without weakening safety checks.
- Unified valid-offer checks across pack selection, feasibility prices and quality upgrades.
- Expanded the library from 78 to 100 entries with 22 distinct dishes, catalogue ingredients,
  BG/EN instructions and calculated nutrition. Cooking/editorial validation remains necessary.
- Added per-recipe whole-pack coverage checks, seeded generation/replay checks and five tight-budget
  variations. Backend typecheck and all 146 tests pass; secret scan and diff whitespace check pass.
- With fixture prices the default €55 case costs €52.95. This is not a live-price claim.
- Added `docs/MARKET_REVIEW_2026-11-02.md`: competitor evidence, product priorities and pricing/trial
  experiments. No billing settings changed.
- Access limits: Supabase lists no accessible projects; Actions secret listing is denied (403).
  Production price freshness, matching completeness and secret configuration remain unverified.

## Balanced weekly menus — 2 November 2026

Prepared on `fix/balanced-weekly-menus`:

- After fitting the actual shopping basket to the budget, improve food-group balance within the
  remaining headroom. Penalize concentrated protein families, repeated dishes and dominant starches;
  improve vegetable portions across individual days. Potatoes do not count toward the vegetable goal.
- Group chicken/turkey together and pork/beef/mince together so changing a recipe name does not
  disguise repetition. Existing allowed candidates preserve diet, allergies and store availability;
  freshness and pack-rounded budget checks remain mandatory for each accepted change.
- Keep calorie coverage and protect achieved high-protein targets while balancing. The bounded
  improvement search is not a globally optimal solver or a guarantee of nutritional adequacy.
- Goals are soft: approximately 100 g vegetables per main-meal slot (up to 200 g/day), at most
  about 40% of mains from one available protein family, and no starch dominating more than half
  the mains. Restrictions and a tight budget can leave goals unmet; BG/EN notes explain this.
- AI Chef instructions now prioritize balance within budget and explain unmet goals as well.
- Regression cases cover €90/€150 budgets across three seeds and honest limitations at €55.
  The reported €300 household (2 adults, children aged 5 and 1, no allergies) passes with full
  catalogue and Lidl fallback coverage. All 155 backend tests and typechecking pass. Existing
  diet/allergy, mixed-household, high-protein, calorie, freshness and thin-store tests remain.

## Seven-day week and visible weekends — 2 November 2026

Prepared on `fix/seven-day-week`:

- Added a BG/EN "Full week (7 days)" duration shortcut that saves `timeframe_days = 7`.
- Replaced the menu's horizontally clipped day selector with wrapping buttons and an explicit
  total day count, so Saturday/Sunday cannot disappear off-screen on narrow phones.
- Enforced requested day coverage for library results and again before persistence; a five-day
  result or duplicate day indices cannot be saved as a completed seven-day request.
- Regression: €300, two adults, children aged five and one; Monday 2 Nov through Sunday 8 Nov,
  seven day indices and 21 meals. Custom durations and the existing three-day free-plan entitlement
  remain as configured; a weekly billing subscription does not override a custom duration.
- The five-day report cannot be conclusively attributed without the live saved menu/preferences.
  Existing generation uses stored duration and the original library already loops over all days.
- Android changes are source changes pending a signed app release. The hosted signed 1.3.9 APK
  has not been replaced; the original signing key is not available in this workspace.

## Website onboarding recovery — 2 November 2026

The initial website improvements were delivered only as a ZIP and had not reached GitHub.
Restored on `fix/restore-website-onboarding`: bilingual APK installation/setup instructions,
pricing-to-download actions, FAQ, keyboard focus/skip navigation and shared download configuration.
Preserved the confirmed company name Peshets LTD and the signed 1.3.9 APK. No new Android release.

Plugin access was checked: Supabase, Vercel, Cloudflare, TinyFish and Railway authenticate.
Base44 is a separate project and remains unchanged. Google Cloud/Play Console access is unavailable.
The live database is reachable through Supabase MCP, while its direct PostgreSQL host is IPv6-only
and unreachable from this workspace. The latest nightly log shows DATABASE_URL exists but its
pooler returns tenant/user not found; its hostname needs correction. GitHub Actions secrets write
access is denied to this integration. Live prices remain expired and sold_by_weight is unapplied.

## Blockers for the owner (nothing else gets the app working end to end)

0. `[!]` **Anthropic API credit** (28 Oct, 11:40): every menu fails because the API key's account is out of
   credit ("Your credit balance is too low to access the Anthropic API"). Top up at console.anthropic.com →
   Plans & Billing (the workspace of the key in Vercel `koshiyam-api` → `ANTHROPIC_API_KEY`), ideally with
   auto-reload. The app now says "the menu service is temporarily unavailable" for this instead of blaming
   the budget, and a failed menu does not use up the free plan. Still failing at 15:59 on 28 Oct: the key
   belongs to organisation `eaf34fec-8905-44b6-a130-0560b36e7850`, workspace `wrkspc_01MChdkxd7bDzL7okC1zJQ77`;
   the credit must be on that organisation. **Still failing on 1 Nov (03:21)**: no menu has ever been generated
   in production yet. The same missing credit stops the nightly product matching (2,132 of 9,375 products
   matched to ingredients) and the daily maintenance agent. **Update 1 Nov**: menus and swaps no longer need it
   (the recipe library, below); still needed for the nightly product matching and the maintenance agent.

1. `[!]` **`DATABASE_URL` GitHub secret** (Supabase → Connect → *Session pooler* URI). Without it the
   nightly scraper cannot write, and production has no prices after the one-off seed goes stale (48 h).
   **Still missing on 1 Nov**: the "Nightly prices" workflow has failed every night since 29 Oct; the newest
   prices are from 28 Oct. Menus only use prices from the last 14 days, so from about 11 Nov menus fail with
   "no prices" even after the Anthropic credit is added.
2. `[x]` (28 Oct, 16:33: live `sk_live_` key set and `koshiyam-api` redeployed; no checkout has run yet, so
   Stripe's product, prices, portal and webhook will be created by the first one. Roll the key, since it was
   pasted in chat, and redeploy.) **`STRIPE_SECRET_KEY` in Vercel `koshiyam-api`** must be the Stripe *secret* key (`sk_test_…` or
   `sk_live_…`); the current value is something else (confirmed 28 Oct, 15:59: "not a secret or restricted API
   key"), so payments answer "not available". That is the only Stripe setting needed now: on the first checkout
   the API creates the product, the three prices, the customer-portal configuration and the webhook endpoint,
   and stores the key and the webhook signing secret in Supabase Vault (migration `20261028000900`, applied),
   where the `stripe-webhook` function (v4, deployed) reads them. If Stripe has no terms-of-service URL,
   checkout goes on without the terms checkbox. After changing the variable, redeploy `koshiyam-api`.
3. `[!]` **Supabase Auth → URL configuration**: Site URL `https://viraltrending.online`, redirect URLs
   `koshiyam://auth` and `https://admin.viraltrending.online/auth/callback` (fixes the `localhost:3000`
   e-mail confirmation link). Password policy: min 8, "lowercase, uppercase, digits and symbols",
   leaked-password protection on.
4. `[!]` **Google sign-in**: an OAuth *Web* client ID in Google Cloud, added to Supabase Auth → Google
   and to the app as `GOOGLE_WEB_CLIENT_ID`.
5. `[~]` **GoDaddy DNS**: `CNAME api` and `CNAME admin` are in and verified; their TLS certificates were
   issued on 28 Oct, so `https://api.viraltrending.online` and `https://admin.viraltrending.online` answer.
   Still open: the apex `viraltrending.online` (and `www`) point at GoDaddy parking (`160.153.0.183`, 404).
   Set the apex `A` record to `216.198.79.1` and `www` to `CNAME cname.vercel-dns.com`, then move the apex
   from the `viraltrending-landing` project to `koshiyam-web`.
6. `[x]` **Migrations** (checked 28 Oct): `own_daily_counts`, `loyalty_prices`, `pantry` and
   `household_sharing` are applied in production, and the temporary `seed_upload` schema and
   `public.seed_upload_put` function are gone.
7. `[!]` **Google Play**: Play Console account, then the billing decision below.
8. `[!]` **Google Maps (Places API) key** for the store map. Update 31 Oct: 353 stores still have no point
   (Broshura.bg placed 116 more, see below). Original note: 469 stores with prices (Minimart 294, T Market
   62, Kome 36, Lidl 35, CBA 32, Fantastico 9, METRO 1) still have no coordinates, and the app only shows
   stores with a point (561 do, after the OpenStreetMap matching below). The nightly scraper looks each one up with Google Places once a key is set: Google Cloud
   → a project with billing → enable "Places API (New)" → Credentials → API key restricted to that API →
   GitHub repository secret `GOOGLE_MAPS_API_KEY`. Without it OpenStreetMap places them, more slowly and
   less often.

## To do, in order

Everything still open from all the owner's lists, in the order it will be done. Details are in the
sections below.

My queue:

1. `[x]` Production seed: imported on 28 Oct (1030 stores, 472 with coordinates in 93 cities; 9375
   products; 68213 prices; 219 baseline prices; 8 scraper runs). The temporary upload schema and function
   are dropped and the waiting migrations are applied.
2. PR #10 (pantry barcode scanner): CI green, merged.
3. `[x]` App 1.3.0 (versionCode 4): a signed APK with everything since 1.2.0 (encrypted session, card-price badge,
   pantry check and scanner, holiday message) on the download page; `/api/version` reports it as latest.
4. `[x]` Mixed-diet households (shared base + add-ons per diet group).
5. `[x]` Household sharing (app 1.3.3): Profile → Household → "Invite someone" makes an 8-character code
   (48 hours, once); "Join with a code" on the other phone. Members see the owner's menu and shopping
   list, ticks reach every phone live (Supabase Realtime), members cannot generate their own menu (409
   `household_member`). Migration `20261028000700_household_sharing.sql` is applied.
6. Offline swaps: a swap requested without a connection waits in a queue and is sent when back online.
7. Referral programme: invite link and code; a free month for both once the friend pays (Stripe coupon;
   live after blocker 2).
8. PostGIS: indexed nearest-store lookup.
9. Weekly social post and SEO page made from real menus and prices.
10. `[x]` Certificate pinning for `api.viraltrending.online` (app 1.3.3): pins on the Let's Encrypt (X1, X2,
    YR, YE) and Google Trust Services (R1, R3, R4) root keys, expiring 2027-10-28. The live chain (YR1 →
    Root YR → ISRG Root X1) matched on GitHub; the "Certificate pins" workflow re-checks it daily.

Fixed 28 Oct: nobody could get into the app. Supabase's built-in mailer sends about two e-mails an hour,
so most sign-ups never got their confirmation link (`429 over_email_send_rate_limit`), and Google sign-in
was in a build without a Google client ID. Sign-up now goes through `POST /api/auth/signup` (account
created confirmed, 5 per address per hour), a stuck unconfirmed sign-up can simply register again, and
the Google button only shows when the build has `GOOGLE_WEB_CLIENT_ID` (blocker 4). App 1.3.1.
`[!]` To bring back e-mail confirmation and password-reset e-mails at volume: custom SMTP in Supabase
Auth (e.g. Resend or Brevo, a sender on viraltrending.online).

Fixed 28 Oct: stores did not load on the map, so nobody could get past the location step. Two causes:
production had no stores (the seed had never been imported; it is now), and `api.viraltrending.online`,
the app's API address, had no TLS certificate, so every API call from the app failed (now issued). The
store step also no longer stalls quietly: "Use my location" says when there is no fix and points to the
city list, the city list has a retry, and Save shows an error instead of doing nothing or crashing on a
network error. App 1.3.2.

The API verifies sign-ins with `@supabase/server` (`verifyAuth`, ES256 keys from `SUPABASE_JWKS_URL`).
It accepts the new `SUPABASE_SECRET_KEY` (`sb_secret_…`) or the legacy `SUPABASE_SERVICE_ROLE_KEY`;
`koshiyam-api` has the legacy key today. To switch, add `SUPABASE_SECRET_KEY` (Sensitive, Production
and Preview) in Vercel and remove the legacy key later.

Stores from Google Maps (28 Oct): the nightly scraper places stores with the Google Places API (official
API only; Maps pages are never scraped), OpenStreetMap as the fallback. A Google hit counts only when the
place is the chain's grocery shop in the store's city. Google allows caching coordinates for 30 days, so
points record their source and age, are refreshed after 25 days and cleared after 30; the place ID is
kept. New stores are not imported from Google: a store needs KZP prices to be useful, and every priced
store is already in the database. Migration `20261028000500_store_places.sql` is applied. Needs blocker 8.

Stores from OpenStreetMap (28 Oct): the nightly run pulls every shop of our chains in Bulgaria from Overpass
(797 shops) and places a store when one shop matches it beyond doubt (same chain, street and number, or the
city's last unplaced store when OSM and KZP count the same number of shops); shops without a street tag get
one Nominatim reverse lookup. First run done by hand: 89 stores placed in production (Minimart 38, Lidl 23,
Fantastico 17, T Market 9, CBA 2), 561 of 1030 on the map, 93 cities. Points are tagged
`location_source = 'osm'` (migration `20261028000600_store_osm_source.sql`, applied). Google Maps pages are
not scraped (Google's terms forbid it; their data comes only through the Places API, blocker 8).

Store step (28 Oct, app 1.3.4): after "Use my location" or picking a city, the list also offers every store
of that city that has prices but no map pin yet ("Show N more stores in <city>", with a search box), via
`stores_in_city()` (migration `20261028000800_stores_in_city.sql`, applied). Every priced store can be chosen
now; pins keep arriving from the nightly matching. A live area search on Google/OpenStreetMap was
considered and not built: the limit is prices (KZP), not discovery, so it would surface stores the app cannot
price, add seconds to the step and break the Overpass/Nominatim usage policies at app scale.

Stores from Broshura.bg (31 Oct): its store pages carry schema.org `Store` markup (address, postcode,
coordinates); robots.txt allows them. `scrapers/koshiyam_scrapers/broshura.py` reads the pages of chains with
stores still missing a point and places them with the OpenStreetMap matching rules; once a week (Sunday),
since the pages are heavy. First run by hand: 524 pages, 116 stores placed (Minimart 63, T Market 34, Lidl
17, Fantastico 1, METRO 1), `location_source = 'broshura'` (migration `20261031000100`, applied). Its
supermarket offers are leaflet images only, so prices still come from KZP. Same day: the "Nightly prices"
workflow's configuration check crashed before checkout (it now prints the missing-secret error). PR #18.

AI without Anthropic credit (1 Nov): every AI call (menus, swaps, the nightly product matching) now goes to
Vercel AI Gateway when the direct Anthropic API is unavailable (`AI_PROVIDER=auto`; `gateway` uses only the gateway).
The gateway serves the same Claude models (default `anthropic/claude-sonnet-5.5`, `AI_GATEWAY_MODEL`) billed to the
Vercel team, and signs in with the deployment's OIDC token, so no key is needed. `/api/health` reports
`ai.gateway` = ready | no_credit | no_sign_in. `[!]` If it says `no_credit`: Vercel → AI Gateway → add credits.
The weekly-deals job reads the TinyFish key from Supabase Vault (`koshiyam_tinyfish_api_key`, stored) when the GitHub
secret is not set.

TinyFish (1 Nov, app 1.3.8): the web agent key is in Vercel `koshiyam-api` (`TINYFISH_API_KEY`). (1) Weekly deals:
`scrapers/koshiyam_scrapers/sources/deals.py` has the agent read the food offers on Lidl, T Market and CBA's own sites on
Mondays and Thursdays and loads them as chain-wide prices; tested on Lidl (21 offers in 7 minutes). (2) Fallback: it
stands in for the Kaufland scraper on a night that scraper fails. Fantastico and METRO block automated visitors and are
not visited; BILLA is not visited without permission. `[!]` Needs the GitHub secret `TINYFISH_API_KEY` (same key) for
the nightly job. (3) "Check online" on the shopping list (`POST /api/products/search-online`): the item on the user's
chains' websites with the listed price, through TinyFish Search. TinyFish cannot write menus (it is not a general AI).

Menus without AI (1 Nov): a recipe library of 73 Bulgarian home-cooking recipes (`backend/src/library/recipes.ts`:
breakfasts, snacks, soups, mince, chicken, pork, beef, fish, vegetarian and vegan mains, keto dishes; BG and EN names
and steps; only catalog ingredients) and a code planner (`backend/src/library/planner.ts`). It keeps the recipes this
household may eat (diet, allergies, exclusions, child safety, stores), sizes portions to the calorie target, fills
the week with variety first (no dish twice a day or two days running, the main protein rotates, meat for meat
eaters), puts fresh meat and fish only on the days they keep for, gives meat eaters a side next to a vegan's shared
dish, and spends against the real shopping list (open packs reused), swapping in cheaper dishes until the budget fits.
Swaps come from the library too (safe, cookable that day, honouring the reason, within the unspent budget). The
result passes the same safety, freshness and budget checks as an AI menu. `PLANNER=auto` (default): library first,
AI only when the library has no menu for the household; `library`: never the AI; `ai`: always the AI. `/api/health`
shows `planner`. Tests: `backend/test/library.test.ts` against the real catalog (seed migration). So menus and swaps
work without Anthropic or AI Gateway credit; the AI is still used for the nightly product matching.
Live check after the merge (1 Nov, 22:35): `/api/health` shows `planner: auto, 67 recipes` and `ai.gateway: no_credit`.
But the open-data prices are only valid for two days and expired on 29 Oct, so every store plans with its chain's
baseline list alone (18 to 38 of 68 ingredients), and the library could not fill a week. Fix (PR after #21): 73
recipes (six from basic staples), close substitutes when an ingredient is not on sale (oils, tomatoes, spinach,
bread), and seasonings, aromatics and cooking oil left to the household's kitchen with a note on the menu. Every
chain's baseline list now gives a full week, except Kaufland's (18 items, no eggs or oil): it fails cleanly, and its
own scraper prices return once the nightly job runs. The real fix is still `DATABASE_URL` (blocker 1).

End-to-end audit (1 Nov, after #22): the real planning code on production data for 2 adults + 1 child, 150 лв
(76.69 €), peanut and milk allergy, Lidl + Kaufland + BILLA in Varna. Result: a safe menu for 66.93 €. Found and
fixed (app 1.3.9): (1) a chain with old data lost its still-valid offers (Kaufland's scraped prices), now kept with
the baseline filling only the gaps; (2) chosen stores without any price (BILLA) are named on the menu; (3) a
"high protein" diet (at least 120 g protein per adult a day, the menu says what the budget allows; migration
`20261101000100`, applied); (4) chili peppers and blue cheese no longer count as peppers and white cheese (3
products unmapped in production, matcher exclusions); menus of households with allergies remind them to check labels
for traces, which the catalog cannot know; (5) the list drops a shop that saves less than max(2 €, 3%).
Still open from the audit: payments never ran end to end (0 Stripe events), 23% of products mapped, store routing
with travel costs, receipt scanning, spending insights.

Production audit (28 Oct, app 1.3.7): `AUDIT_REPORT.md`. Offline ticks sync as soon as the phone is online,
Supabase is certificate-pinned too, the admin dashboard is gated in the proxy, a CI job blocks committed
secrets, and several ignored database errors are now reported.

Waiting on the owner: blockers 1-8 above, plus:

- `google-services.json` for push notifications (FCM);
- a PostHog or Mixpanel key;
- a YouTube Data API key for Agent 4, the Viral feed and its missing-ingredient fallback;
- a Play service-account JSON for Fastlane;
- the final name: "КоШиЯм" or "BudgetBite" (APK file name, store listing).

## Tooling

- `[x]` `.mcp.json`: the Supabase MCP server for this project (each developer signs in with `/mcp`).
  Supabase's optional agent skills: `npx skills add supabase/agent-skills`.

## Phase 1 — critical auth and build blockers

- `[!]` Supabase Site URL / redirect URLs → owner, blocker 3 (the dashboard setting is not reachable
  from code; `supabase/config.toml` documents the values).
- `[x]` Google sign-in through Android Credential Manager (`AuthRepository.signInWithGoogle`); needs
  blocker 4 to switch on.
- `[x]` Strong passwords at sign-up: ≥8 characters, lowercase, uppercase, digit, symbol, live checklist,
  server `weak_password` message (`domain/Logic.kt: PasswordPolicy`).
- `[x]` APK download headers: `Content-Type: application/vnd.android.package-archive`,
  `Content-Disposition: attachment` (`web/next.config.ts`). File name is `koshiyam.apk`.
  `[!]` Rename to `BudgetBite.apk` only once the brand is decided (the app is "КоШиЯм" everywhere).

## Phase 2 — database and scraping

- `[x]` Schemas: `profiles` (users), `preferences`, `subscriptions`, `stores`, `products`, `prices`,
  `menus`, `grocery_items`, plus RLS on every table.
- `[ ]` PostGIS on `stores` (today: plain lat/lng with a distance query; PostGIS adds an indexed
  `geography` column for nearest-store lookups).
- `[ ]` `viral_recipes` table (with Agent 4).
- `[x]` Scrapers for Kaufland (offers + store finder), Lidl / METRO / BILLA / Fantastico / T Market / CBA /
  Minimart / Patsoni / Kome (official KZP open data, per store), BILLA store locations.
- `[-]` Celery + Redis: one nightly batch job does not need a queue or a broker; GitHub Actions (or
  Railway) cron runs it with no servers to keep alive.
- `[-]` Rotating residential proxies: that is evading the retailers' bot protection. The pipeline uses
  official open data and sources whose robots.txt allows it.
- `[x]` Store GPS mapping: retailer store finders where they publish coordinates, OpenStreetMap
  Nominatim for the rest (1 request/second). The "chain + city" fallback is used only when the chain has
  one store in that city, and a point another store of the same chain already has is never saved: the
  first pass had stacked up to 68 stores on one point. Stores whose address cannot be found (many Minimart
  addresses read "кв. Чайка до бл. 68") stay without a point and are chosen by city.
- `[x]` Nightly run at 02:00 Sofia time (`.github/workflows/scrapers.yml`, 00:00 UTC) → needs blocker 1.
- `[~]` One-off production seed from a real local run of 28 Oct (1,030 stores, 472 with a checked map point;
  9,375 products, 2,132 mapped; 68,213 prices; 219 baseline rows). The batches are uploaded to the private
  `seed_upload` schema in production and verified; the import and the clean-up (drop the temporary upload
  function and the schema) wait for one confirmation in the Supabase connector (blocker 6). Prices count as
  fresh until 30 Oct 06:00 UTC; after that menus use 30-day baselines until blocker 1 is done.

## Phase 3 — AI pipeline

- `[x]` Agent 1, data structurer: rule matcher + AI normaliser for unmapped products
  (`/api/cron/normalize`); ultra-processed and imitation products penalised (`quality_score`,
  `is_low_quality`).
- `[x]` Agent 2, safety layer: hard-coded allergen and diet exclusions before and after the model
  (`backend/src/domain/safety.ts`); a menu that fails is regenerated, never shown.
- `[x]` Recipe library + code planner: menus and swaps without AI, the Chef only as a fallback (see "Menus without
  AI" above).
- `[x]` Agent 3, the Chef: budget-bound menus, difficulty tiers Novice → Master Chef, cuisines,
  perishables front-loaded into the first 48 h, `POST /api/menus/swap` reusing what is already bought.
- `[!]` Agent 4, viral engine: YouTube Data API needs an API key; TikTok has no public search API
  (its Research API needs an approved application). Official APIs only.

## Phase 4 — apps

- `[x]` Admin dashboard (`admin.viraltrending.online`): MRR, subscriptions, AI cost per user and per
  menu, scraper success rates, errors, infra cost, reported issues, missing-store requests.
- `[x]` Android: Bulgarian / English, GPS + city store selection, Home (budget ring, eat-within-48 h,
  today's meals), Menu (day scroller, difficulty colours, swap sheet, recipe macros), Shopping (by trip
  or aisle, offline), Profile.
- `[ ]` "Viral" feed tab (after Agent 4).
- `[x]` Room for the offline shopping list; WorkManager for cook-today and trial reminders.

## Phase 5 — security, billing, compliance

- `[x]` Stripe Checkout: €8/week, €20/month, €200/year, 7-day trial (one per person: device + card
  fingerprint); needs blocker 2 and `npm run stripe:setup`.
- `[x]` 48-hour automatic refund: Supabase Edge Function `stripe-webhook` (deployed; needs its Stripe
  secrets).
- `[!]` Google Play Billing: Play policy requires Play Billing for subscriptions bought inside an app
  installed from Play (the EEA allows "alternative billing" through Play's programme). Stripe stays for
  the web and direct APK. Decide before the Play listing.
- `[x]` Administrators (`public.app_admins`, migration 1000, applied): every Premium feature without a
  subscription and an "Administrator" line in Profile and Premium; bigar1234@gmail.com is one. The web
  dashboard keeps its own allowlist, `ADMIN_EMAILS` in Vercel `koshiyam-web`.
- `[x]` Registration asks for the password twice (app 1.3.6).
- `[x]` Dependabot: backend `npm audit` clean (unused `@vercel/node` removed, zod pinned by override).
- `[x]` R8 shrinking and obfuscation in release builds.
- `[x]` Cleartext traffic blocked by network security config; backups and device transfer exclude all app data.
- `[x]` Certificate pinning (CA root keys, expiry 2027-10-28) for the API and Supabase; checked daily by `pins.yml`.
- `[x]` Production audit (app 1.3.7): see `AUDIT_REPORT.md`.
- `[x]` Session tokens encrypted with AES-256-GCM under an Android Keystore key
  (`data/secure/KeystoreSessionManager.kt`; the deprecated `security-crypto` library is not used). A
  session saved by an older version is moved over on first launch. The Room cache (menus and the shopping
  list) is not secret, stays in the app sandbox and is excluded from backups.
- `[!]` Fastlane upload to the Play beta track: needs a Play service-account JSON.

## Security hardening list

- `[x]` R8 / ProGuard.
- `[-]` DexGuard: commercial licence, and there is nothing secret in the APK to hide: only public client
  values (the Supabase anon key is designed to ship, data is protected by RLS); every secret is server-side.
- `[x]` Keystore-backed key for the session tokens (see Phase 5).
- `[!]` Play Integrity attestation on sensitive endpoints: needs the Play Console + a Google Cloud project.
- `[-]` Client-side anti-debugging / anti-instrumentation that kills the app: bypassable by anyone who
  can patch the APK and it breaks accessibility and test tooling; the backend does not trust the client
  (auth, RLS, server-side limits), and Play Integrity covers attestation once available.
- `[x]` Block cleartext HTTP (see Phase 5). `[ ]` Certificate pinning (see Phase 5).
- `[x]` Backend isolation: planning, pricing, safety, billing and refunds all run server-side; the app
  only sends inputs and renders results.
- `[x]` Server-side limits and validation: zod schemas on every endpoint that takes input, daily menu and swap limits,
  RLS row limits on requests and tickets.
- `[x]` Credential Manager for sign-in (passkeys can be added through Supabase once it supports them).

## Operational requirements

- `[x]` Loyalty-card prices: Kaufland's K-Card offers (574 of the week's tiles, all dropped before) are
  kept at the price everyone pays, with the card price in `prices.loyalty_price_eur`. Totals never use it;
  the shopping list shows "With store card: X €". The KZP open data has no loyalty column.
- `[x]` Deterministic maths: the model returns ingredient ids and quantities only; packs, prices and
  totals are computed from database prices in code (`backend/src/domain/grocery.ts`).
- `[x]` Glitch-price tripwire: a price more than 80 % below its 30-day average is quarantined (not used
  by the planner or the fallback prices) and listed on the admin dashboard (`quarantine_glitch_prices()`).
- `[x]` Forced update: `GET /api/version` returns the minimum app version (Vercel `MIN_APP_VERSION_CODE`);
  older apps show a screen that cannot be dismissed, with the download link.
- `[x]` Whole-pack charging and leftovers: the list buys whole packs and later meals use the rest
  before buying more; swaps reuse leftovers.

## Edge cases

- `[x]` "Check your pantry": the Grocery tab lists the shelf-stable staples on the list; "I have it"
  ticks the item off (offline too) and remembers it (`preferences.pantry`). New menus and swaps use pantry
  staples for 0 € and leave them off the list. Profile → My pantry removes one when it runs out.
- `[x]` Mixed-diet households (e.g. 1 vegan, 3 meat eaters): "Does anyone eat differently?" in the
  household step (`preferences.diet_groups`). Every recipe is a shared base all diets at the table can eat,
  plus add-ons for one group (the meat eaters' sausage next to a vegan stew), sized to that group. The
  safety layer checks the base against every diet and each add-on against its own group; the shopping list
  buys the base for everyone and add-ons for their group only.
- `[~]` Offline queue: shopping-list ticks queue in Room and sync later; swaps still need a connection.
- `[-]` BGN → EUR conversion: Bulgaria has used the euro since 1 January 2026; prices (KZP reports EUR),
  budgets and Stripe are all in euros, so there is nothing to convert.
- `[x]` Stripe customer portal for cards and invoices (`/api/billing/portal`, Premium screen).
- `[!]` Firebase Cloud Messaging for server pushes: needs `google-services.json`; the trial reminder
  already works locally through WorkManager.
- `[ ]` Referral programme ("invite a friend, get a free month").
- `[ ]` Missing-ingredient fallback for viral recipes (with Agent 4).

## Cooking and household UX

- `[x]` Kitchen mode: the screen stays on while a recipe is open.
- `[x]` Baking: the Chef sizes doughs with baker's percentages of the flour weight.
- `[x]` Timer chips: "варете 10 минути" becomes a chip that starts the clock app's timer.
- `[x]` Pantry barcode scanner: Profile → My pantry → Scan. CameraX preview with ML Kit's on-device
  barcode model (no image leaves the phone), the product name from Open Food Facts (only the barcode is
  sent), then "Which staple is this?" with the best name matches first. Camera permission asked on use.
- `[ ]` Household sharing with Supabase Realtime on the shopping list.
- `[x]` Date-aware Chef prompt: season plus holidays inside the plan (Великден, Гергьовден, Никулден,
  Бъдни вечер, Коледа, New Year) with their dishes.
- `[x]` In-app account deletion; `/api/account/delete` cancels Stripe, deletes the customer and the
  Supabase user (everything else cascades).
- `[x]` First-launch consent for crash reporting (Sentry), off unless accepted, switch in Profile.
  Analytics will use the same opt-in once a provider is chosen.
- `[x]` Empty-scrape fallback: chains without a fresh run are priced from `baseline_prices` (30-day
  averages). When a Bulgarian public holiday (Easter Friday–Monday included) fell in the last two days, the
  menu says shops published no prices over the holiday; otherwise "store data is being updated".

## Growth and operations (earlier phases 7–10)

- `[x]` BG/EN everywhere, AI output in the app's language.
- `[-]` Redis cache between API and scrapers: prices change once a night; Postgres serves them directly.
- `[!]` PostHog / Mixpanel funnel: needs a project key.
- `[x]` In-app "Report an issue", auto-tagged, on the admin dashboard and in the maintenance brief.
- `[!]` Play Console, 20-tester closed test, store listing, Data Safety form.
- `[x]` Landing page with a "calculate your savings" input.
- `[ ]` Weekly social post / SEO page generation from real menus and prices.
- `[x]` Sentry crash reporting (Crashlytics `[!]` would need Firebase).
- `[x]` Learning from swap reasons: the household's swaps of the last 90 days become Chef rules for the next
  menu (dishes rejected for taste are not served again; two "too hard" or "too expensive" swaps make every
  meal novice/moderate or the cheapest recipes) (`backend/src/domain/swapLessons.ts`).
- `[x]` Autonomous maintenance agent (daily incidents, weekly model check, PRs only).

## Worker synchronization — 3 November 2026

The current controlling delivery record is `docs/LAUNCH_CHECKLIST.md`. It supersedes historical
blocker counts above. Synchronized main through merged PR #40 (`dd4a2a1`); security PR #34,
scraper PR #38 and verified APK publication PR #39 are merged. Fresh price ingestion and the
sold-by-weight columns are now verified live. The launch decision remains HOLD; the existing
signed 1.3.9 APK is not a rebuild of current source and no acceptance gate has been fabricated.

Continued on `continue/worker-handoff-20261103`: Checkout cannot remove required terms consent
or silently convert an unavailable trial check into immediate payment. Full handoff/evidence:
`docs/WORKER_SYNC_2026-11-03.md`. Signing-key recovery, external authentication, domain/DNS,
billing sandbox/device acceptance and legal details remain prerequisites in the launch checklist.

## 3 November 2026: security pass, store and pricing data fixes
- **Domain:** the move to koshiyam.app landed separately in PR #44; this work only adds headers on top of it.
- **Security:** HSTS (includeSubDomains, preload), a Content Security Policy and COOP on the site; HSTS, nosniff,
  no framing, no-referrer and `default-src 'none'` on the API (the billing return page has its own narrow policy).
  Dependabot (npm, pip, Gradle, Actions; weekly). Code scanning is switched on in GitHub settings (default setup).
  npm audit: 0 issues (minor/patch updates applied); pip-audit: pytest raised to 9.0.3; all 229 Android runtime
  artifacts clean on OSV.
- **Data:** 16 BILLA and 2 Minimart stores had no town and were unreachable; the parser now reads BILLA's
  "Билла 205 САНДАНСКИ УЛ. …" names, and production rows were fixed (126 towns listed).
- **Owner actions:** Supabase leaked-password protection; GitHub code scanning (CodeQL default setup), secret
  scanning and push protection.
- **Weighed goods:** METRO's "~10КГ КАРТОФИ" style items are priced per kg. The list used to say "7 × ~10КГ КАРТОФИ"
  for 7 kg (it read as 70 kg). Per-kg and variable-weight items are now bought by the weight the menu needs (rounded
  up to 50 g, at least 100 g) and listed as "КАРТОФИ 50/70 · 6,6 кг". `current_offers_v2` returns
  `products.sold_by_weight` (applied in production; 519 products flagged); the scraper marks "~N КГ" / "около N кг"
  items as weighed.

## 3 November 2026 (evening): menus vary again; Bulgarian dishes; price pipeline audit
- **Why menus repeated:** a recipe was only eligible when every ingredient had a price in the chosen stores. METRO's
  KZP feed has no fresh tomatoes or peppers, so only 7/29 breakfasts and 15/60 lunches qualified. Now an ingredient
  without a store price is listed at the national median (reference price as last resort), labelled
  "(ориентировъчна цена)", and the menu note names those items. Measured on METRO coverage: 19–20 distinct dishes
  a week (was 12) and 22–34% overlap between generations (was 64–92%). The balance pass no longer converges every
  generation onto the same week.
- **Recipes:** removed 11 filler dishes (fried potatoes with eggs, peas with eggs, potato omelette, eggs in tomato
  sauce on toast, savoury oats with egg, plain chicken with rice, rice with peas and carrots, duplicate oat bowls);
  added 26 traditional Bulgarian dishes in original wording (`backend/src/library/bulgarianRecipes.ts`): тутманик,
  катми, принцеси, пърленки, курбан чорба, супа топчета, доматена супа, спаначена супа, крем супа от тиквички,
  зелеви сарми, пълнени тиквички, кюфтета по чирпански, пилешко фрикасе, пиле по селски, пилешка яхния, телешко
  варено, чомлек, свинско с картофи, свинско с праз, рибна плакия, хек пане, чушки с боб, чушки бюрек, сирене по
  шопски, кашкавал пане, снежанка, плодова салата. Library: 115 recipes. Recipe sites were not scraped (gotvach.bg
  disallows AI crawlers; bulk copying would infringe copyright and EU database rights).
- **Price pipeline:** see `docs/PRICE_PIPELINE_AUDIT.md`. Fixed: chains with no price valid today count as stale;
  optional TinyFish deals failures no longer fail the nightly job.

# КоШиЯм launch readiness report

**Date:** 12 December 2026 · **Branch:** `ccr-5e79fd38-xcrwpe` · **Pull request:** #340 (draft)
**Committed:** 14 December 2026. That day `main` (`a575f43`), the two production deployments, production's
migration ledger and the version endpoint were read again; none had changed since 12 December.
**Checked commits:** `a2fa40f` for the product code, `96bb99b` for the CI change made after it (section 3.1)
**Scope:** the whole repository: website, API, database, Edge Functions, price scrapers, Android app, CI.
**Revised:** 23 December 2026. On 15 December the owner asked for a recipe-only site: no prices, no budget and no
shops, only menus and recipes made from what the household wants. Section 4 describes that change and how it was
verified. Statements in sections 1 and 3 that it made wrong are corrected in place and marked *(revised)*.
Sections 2.2 to 2.5 are the audit record of 12 December and are unchanged.

## Decision

**The code is ready to merge after the owner applies four database migrations (section 3.4).**
**The public launch stays on HOLD.** The open items are owner-only and are listed in section 3.8: a tested and
accepted signed APK, Google sign-in, the e-mail sender, live Stripe, company details in the legal pages, device
testing and a backup restore rehearsal. None of them can be closed from this repository.

What this work did:

- An audit of ten areas found **61 confirmed defects** (9 high, 29 medium, 23 low; nothing critical).
  **All 61 are fixed.**
- Reviews of the fixes, and the work of merging and verifying them, found **40 more problems**
  (5 high, 12 medium, 23 low). **39 are fixed**; one is left as it is on purpose (section 2.7).
- One finding is a product policy question, not a defect. It needs the owner's decision (section 2.6).
- Nothing was written to production. The production database and the Vercel settings were read, not changed.
- *(revised)* After 12 December two things changed the product. `main` made menus and swaps free for everyone
  and disabled checkout (pull request #351, merged into this branch). Then the owner asked for the recipe-only
  site, and the API, the website, the scheduled price jobs, the founder dashboard, the blog and the legal texts
  were changed for it (section 4). The Android app is not changed yet. The four migrations were still not in
  production on 22 December.
- *(revised)* On 23 December two independent reviews read the recipe-only change, one the service and one the
  website. With the corrections that followed, they turned up **ten more defects** (1 high, 2 medium, 7 low), two
  of them older than this work. **All ten are fixed** (section 4.8).

What was **not** verified, because it cannot be from here: live Stripe payments, Google sign-in, e-mail
delivery, a signed APK, the Android screens on a device or emulator, the Docker image build and the production
deployments (section 3.2). *(revised)* Nor was the published Android app run against the recipe-only API
(section 4.3).

## Read this before merging

1. **Households with a declared allergy or a gluten-free member get no menu today.** *(revised)* This is
   production's current behaviour, from `main` (pull request #347), not from this work. There the planner
   required a reviewed pack label for every product such a household would buy, and the label register was
   empty. The recipe-only service chooses no products any more, so that check is gone, but the refusal is kept
   on purpose: a recipe's ingredients are filtered by allergen, while the pack a household buys can carry a
   "may contain traces" warning the service knows nothing about. Whether and how to serve these households is
   the owner's decision, and it is now one switch (`SERVES_ALLERGY_HOUSEHOLDS` in
   `backend/src/planner/allergyHold.ts`). Until then the API answers 409 `unverified_product_labels`, and the
   setup form and the help page say so before a household asks for a menu. On 22 December 2 of the 7 households
   with saved settings had declared an allergy.
2. **E-mailed sign-in links that carry a token hash cannot be confirmed on the live site until this pull request
   is deployed** (WEB-R1, section 2.5). The live confirmation page is served with `Referrer-Policy: no-referrer`
   (read on 12 December). A browser then posts the page's form with `Origin: null`, and the callback refuses it.
   Links that carry a `code` instead are not affected. Which kind the Supabase e-mail templates produce is a
   dashboard setting that could not be read from here. After the deployment, the owner should request one
   sign-in e-mail and follow it to the end.
3. **Merging starts two things on `main`.** *(revised)* On 12 December this item also named two production
   price jobs. They no longer start: price and brochure collection is switched off, and `kzp-prices.yml`,
   `scrapers.yml` and `brochures.yml` run only when started by hand (section 4.2). What starts:
   - For the first time since 13 November, the job that builds a signed APK candidate (CI-PUB-1, section 2.5):
     `publish-apk` signs an APK from the merged commit in the `android-release` environment and opens a draft
     pull request named "Release candidate: signed KoShiYam APK for ...". That publishes nothing: the
     candidate's `apk-download` check stays red until its acceptance record is filled in
     (`docs/APK_PUBLICATION.md`). The same guide asks for a required reviewer on that environment; if one is
     set, the job waits for approval. Expect one such pull request for every later push to `main` that changes
     more than the download files: between 4 and 13 November the job opened 28, and 26 were closed unmerged.
   - The blog workflow, which writes to production's `blog_posts` with its own key. Its `seed` step adds the
     post that announces the recipe-only change, in Bulgarian and English, and rewrites the ten shipped posts
     whose text was corrected. Its `maintenance` step writes one short note for each user-facing pull request
     merged in the last 14 days. Pull request #340 carries the label `no-blog`, so it gets no second,
     machine-written announcement (section 4.2).
4. **The published APK hangs up on any answer slower than 10 seconds** (ANDROI-S5, section 2.5). The live version
   endpoint reports `1.4.0+1067.7c54b4f`, built from `main` on 13 November. The fix is in this pull request. It
   reaches phones when the release candidate that the merge builds (item 3) is tested, accepted and merged, which
   are owner steps (checklist R05 to R07). *(revised)* After the merge that version also shows 0,00 € where it
   showed prices, and still asks for shops and a budget, which the service ignores (section 4.3). The same
   release candidate carries a correction to the app's shopping list: version 1.4.0 keeps a line on the phone
   after a swap has taken that ingredient off the week (section 4.8, point 10).
5. **Design provenance is open.** The owner wrote that dot. redesigned the site because "designpath" copied it
   from another site. This report takes "designpath" to mean MagicPath, the tool the repository's website design
   comes from (`docs/PLATFORM_PLAN.md`, section 8); the owner has not confirmed that reading. No branch, commit or
   pull request holds a redesign, and the dot. account connected to this session has no projects. The site in
   this repository, and the open draft pull request #312, still carry the MagicPath design. This pull request
   changes no visual design. The owner needs to say where the redesign is before the public launch.
6. **The repository's migrations did not rebuild the database production has** (SCHEMA-1, section 2.5). Four
   records in production's migration ledger had no file here. They are recovered in this pull request; production
   needs nothing applied for them. Three smaller differences are recorded and left
   (`docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md`).
7. **GitHub starts this repository's scheduled jobs many hours late and drops some** (section 3.9, item 1). The
   nightly price job is set for 00:00 UTC and started between 07:05 and 14:45 UTC in the last week. The cause is
   on GitHub's side; nothing in the workflow files explains it. *(revised)* The price job is no longer
   scheduled. The jobs that still run on a schedule are the blog agents, the maintenance agent, the operations
   swarm and the pin check, and the lateness applies to them.
8. **The APK on the download page was never accepted, and for a time nothing guarded `main`** (section 3.9,
   item 10). During a 39-hour CI outage in November 36 pull requests were merged with no check run on them.
   Two were APK release candidates; on one the acceptance check had failed. The rules on `main` are applied
   today. Nothing in this pull request depends on that history, but the next release candidate does.
9. **The site is now recipe-only** *(added 23 December; section 4)*. Prices, the budget, the choice of shops and
   the shop finder, brochures, loyalty cards, the savings calculator, "what I have at home" and the online
   product search are removed from the website and the API. Nothing is deleted from the database. Three things
   follow at the merge:
   - The two Vercel projects deploy separately. For the minutes in which only one of them is new, a household
     that finishes the new three-step setup can be refused one menu by the old API ("choose at least one store
     first"), and the old website shows a new menu with costs of 0. Nothing is stored wrongly, and a second try
     after both deployments works.
   - Version 1.4.0 of the Android app keeps working, but it shows 0,00 € and still asks for shops and a budget
     until it is updated. Its requests for a missing shop and its `store_data` tickets are no longer acted on.
   - The terms, the privacy policy and the EULA are changed in both languages (section 4.2). The owner should
     read the changed clauses before the merge.
10. **The rule of pull request #338, merged into `main` on 22 December, is not carried over** *(added
    23 December)*. It keeps baby purées that contain fish, but were catalogued as plain carrots or pasta, out of
    the shop offers a menu may buy. This branch removes the selection of shop offers altogether, so the rule and
    its test file have nothing left to guard (section 4.5). If this pull request is not merged, #338 stays in
    force on `main`.

Contents: [1. Architecture and product brief](#1-system-architecture-and-product-brief) ·
[2. Audit and remediation](#2-audit-report-and-remediation-plan) ·
[3. Launch readiness](#3-launch-readiness-report) ·
[4. The recipe-only change](#4-the-recipe-only-change-15-to-23-december)

---

## 1. System architecture and product brief

### 1.1 What the product does

*(revised)* A Bulgarian household says who eats (adults, children and their ages), for how many days and meals,
how they eat (diet, allergies, foods to leave out, favourite foods) and what they want from the menu (a goal and
a cooking style). КоШиЯм returns:

- a week of meals from reviewed Bulgarian recipes, with portions sized per person;
- a separate baby menu (6 to 11 months) and toddler menu (1 to 2 years) when the household has such children;
- one list of the ingredients the recipes need, with amounts for the household, to tick off while shopping;
- a swap of any one meal, because it is too difficult or not to the household's taste, without breaking the rest
  of the week or the list.

There are no prices, no budget and no shops anywhere in the product. The interface is Bulgarian first. Menus are a
general guide, not medical advice. Until 15 December the product also priced a shopping list in whole packs from
the household's chosen shops, inside its budget; section 4 records what was removed.

### 1.2 Systems

| System | Technology | Runs on | Source |
|---|---|---|---|
| Public site, signed-in web app, founder dashboard | Next.js 16 (App Router), React 19, TypeScript | Vercel project `koshiyam-web`; hosts `koshiyam.app` and `admin.koshiyam.app` | `web/` |
| API | TypeScript serverless functions, Node 24, zod, Stripe SDK | Vercel project `koshiyam-api`, region `fra1`; host `api.koshiyam.app` | `backend/` |
| Database, sign-in | Supabase: PostgreSQL 17 with row level security, Supabase Auth. No storage buckets are in use. | Supabase project `vrmcostsvticqtyqycky` (EU) | `supabase/migrations/` (62 files) |
| Edge Functions | Deno | Supabase: `stripe-webhook`, `tinyfish-ingest` | `supabase/functions/` |
| Price and brochure collection *(revised: switched off, started by hand only)* | Python 3.12, httpx, psycopg | GitHub Actions (`scrapers.yml`, `kzp-prices.yml`, `brochures.yml`), none on a schedule | `scrapers/` |
| Android companion | Kotlin, Jetpack Compose, supabase-kt, Room, WorkManager; min SDK 26, target SDK 35; version 1.4.0 (code 14) | APK from `koshiyam.app/download` | `android/` |
| CI and operations | GitHub Actions (12 workflow files), CircleCI (2 files) | GitHub, CircleCI | `.github/`, `.circleci/` |

The repository is public on GitHub; its event feed lists the change from private among the events of
6 December 2026. Everything in it can be read by anyone: every branch and pull request, their history, the
issues and comments, the workflow logs, and this report. Section 3.1 has the scan made for that reason.

The API has exactly 12 function files, the Vercel Hobby limit, enforced by a test. Further endpoints are
operations on `backend/api/health.ts`, reached through six rewrites in `backend/vercel.json`
(`/api/stores/match`, `/api/version`, `/api/catalog/manifest`, `/api/catalog/changes`, `/api/catalog/version`,
`/api/auth/pair`). *(revised)* One cron calls `/api/cron/normalize`: the expert board on Mondays at 08:30 UTC,
which acts only when `BOARD_CMO_SCHEDULED=1`. The daily mapping of products to ingredients is no longer
scheduled.

### 1.3 How data moves

1. **Prices in.** *(revised: switched off.)* Until 21 December the scrapers read official open data (KZP) and
   retailer feeds and wrote stores, products and prices through their own database role, flyer extraction by
   TinyFish went through the `tinyfish-ingest` Edge Function into a staging inbox, and a daily cron mapped new
   products to ingredients. The code, the role and the collected rows remain. No job runs on a schedule, and a
   menu no longer reads any of it.
2. **Preferences.** The household's preferences are one row in `preferences`. Allergies are health data: they
   are saved only with a recorded consent. Saves carry the row's last change time, so one device cannot
   overwrite what another device saved in between.
3. **Menu.** *(revised)* `POST /api/plan/generate` checks at once that the caller is signed in and owns the
   household, that the setup is complete, the allergy hold (item 1 above), that no menu is already being made
   and the rate limit, then plans in the background. The recipe library plans first; an AI model is used only
   when the library cannot cover the household, and never decides safety. Deterministic code
   (`validatePlanSafety`, the baby and toddler rules, the audit that the list covers every recipe) decides
   whether a plan is saved. The apps poll the `menus` row.
4. **Shopping list.** *(revised)* Built from the plan: every ingredient the recipes use, with the amount the
   household needs. No products, packs, prices or shops. The columns of `grocery_items` that held them are
   written with neutral values, because the published app still reads them.
5. **Swap.** *(revised)* `POST /api/menus/swap` takes a lease on the menu, replaces one meal for one of two
   reasons (too difficult, not to the household's taste) and brings the list in line with the changed recipes.
   The reason "too expensive" is still accepted from the published app and treated as a plain swap.
6. **Billing.** *(revised)* Menus and swaps are free for everyone since pull request #351 (14 December):
   `POST /api/billing/checkout` answers 410 and no screen offers a plan. The Stripe code stays: the customer
   portal, cancellation and the `stripe-webhook` Edge Function, which verifies the signature, records each
   event once and keeps `subscriptions` in step, with the 48-hour refund guarantee, the one-trial rule and the
   one-subscription rule. Production has no subscription and has received no Stripe event.
7. **Android.** The app is paired from the signed-in website by QR code; that is its only sign-in today. It
   reads menus and lists straight from Supabase under row level security and keeps the shopping list and loyalty
   cards offline. *(revised)* Section 4.3 says what version 1.4.0 shows after this change.
8. **Releases.** A push to `main` deploys the API and the website on Vercel. When the nine required checks pass,
   `publish-apk` signs an APK candidate from that commit and opens a draft pull request that would replace the
   public download; that pull request cannot pass `apk-download` until `docs/release/acceptance.json` records
   the tested candidate. That job has not run since 13 November; this pull request repairs it (CI-PUB-1).
   CircleCI can also prepare a candidate as a downloadable artifact after a manual approval on `main`; it opens
   no pull request and changes nothing (`docs/APK_PUBLICATION.md`).

### 1.4 Trust boundaries

| Boundary | Rule |
|---|---|
| Browser and Android app to database | Only the public key. All 54 public tables have row level security; a user reads their own rows and their household's menus and lists. |
| Website to API | The website never holds the service key. It forwards the signed-in user's own session. State-changing routes require the same origin. |
| API to database | The service key, server-side only. Every route checks the user first (`requireUser`). |
| Founder dashboard | Separate host. Sign-in is limited to the founder's confirmed e-mail, fixed in code on the website and in the API, and the account must hold an `app_admins` grant. An e-mailed link needs a same-origin confirmation before it opens a session. Board requests to the API are signed with a shared HMAC key. |
| Stripe to webhook | Signature checked with the signing secret; events are recorded once; a missing configuration answers 503 so Stripe retries. |
| Scrapers to database | Least-privilege role `koshiyam_scraper`. It cannot read any Vault secret; provider keys come from the job's own environment. |
| Untrusted text (scraped pages, imported recipes, forum posts, tickets) | Stays data: rendered as text, fenced before any writing agent sees it, never used as instructions, SQL or HTML. |
| Blocked account | Loses its roles at once and cannot write community, staff-facing or profile data, even with a token issued before the block. |

### 1.5 Configuration

Every variable the code reads is listed in the matching template: `backend/.env.example` (27 names),
`web/.env.example` (5), `scrapers/.env.example` (21). Tests compare the scraper template with the code. Android
build settings are in `android/app/build.gradle.kts`, and `docs/SETUP.md` covers the Edge Function secrets. No
template holds a real secret; CI scans the repository for secrets on every push.

The API validates its configuration with zod on the first request (`backend/src/env.ts`) and answers
`Invalid server configuration: <names>` when a required value is missing or malformed. Serverless functions have
no separate start-up step, so the first request is the earliest point. The website's public Supabase settings
fall back to this project's public values when blank. The release pipeline refuses a malformed Android
crash-report address.

The production hosts that remain in code are deliberate, and each has a comment saying why: the default
Supabase project (overridable), the default API address of the website (overridable with `API_BASE_URL`), the
Android app's legal and download links (pinned after a stale setting once sent users to the wrong site) and the
board bridge, which signs requests only for `https://api.koshiyam.app`. No development address and no credential
is in code.

---

## 2. Audit report and remediation plan

*(revised)* This section is the record of 12 December. Every file named in its tables still exists. Five fixes
sat in price code that the recipe-only change later removed, so they no longer exist as code: BACKEN-1 (the
promotions route now answers an empty list), PLANNE-4, PLANNE-6, PLANNE-7 and the planning half of AI-BOA-2 (the
product-mapping half stays). The two tests of CI-TIME-1 no longer plan against a budget. The counts of test files
in 2.1 are those of 12 December; section 4.6 has the counts of 23 December.

### 2.1 Method

Ten areas were audited in parallel by separate reviewers: API, billing, planner, AI and expert board, ingestion,
CI and configuration, database, web security, web client and Android. Each reported finding went to a second
reviewer whose job was to refute it. Only findings that survived count as confirmed: 61, none critical.

Most fixes carry a test that fails without them. Against `main` the branch has 12 more backend test files
(83 to 95), 8 more for the website (60 to 68), 5 more for the scrapers (22 to 27), 5 more database tests
(13 to 18), 32 more CI script tests (39 to 71) and 80 more Android tests (44 to 124). Changes that are only
settings or workflow text, such as `supabase/config.toml`, have no test of their own; CI and the deployment
exercise them.

The fixes were then reviewed again. How far each review got matters for how much weight it carries:

- **Second review, five areas:** 17 findings. Its refuting stage did not run, because the session's usage limit
  was reached. Each finding was instead checked against the code by hand before it was fixed, most with a
  test that failed first.
- **Third review, Android and CI:** 13 findings, handled the same way for the same reason.
- **Fourth review, of the last commits:** it failed completely on the usage limit and produced nothing.
  The commits made since the third review (`ea93538`, `d60fb1c`, `cb654cb`, `9dfbf6b`, `a2fa40f` and the three
  CI commits `6cade63`, `a3251d4`, `96bb99b`) have therefore been checked by their tests, by the mutation
  checks, by the proof runs and by their author's own reading, not by a second reviewer.
- **Found while fixing, merging and verifying:** 10 more, by probing the built website, by merging `main`, by
  running the Android tests against a silent server, by comparing production's schema with the repository, and
  by checking this report's own statements against the CI run history.

### 2.2 High severity (9), all fixed

| ID | Problem found | What changed | Files |
|---|---|---|---|
| AI-BOA-1 | structuredCall never produces AiError for truncated, refused or schema-violating output; the planner and swap retries never run and the billed call is not costed | Every AI answer is checked against our own schema; a cut-off, refused or malformed answer is reported as an AI error, so the planner and swap retries run. | backend/src/ai/client.ts |
| AI-BOA-2 | AI Data Structurer product→ingredient mappings and pack sizes are saved with no deterministic allergen or unit check, so allergy households can be sent to buy nut- or milk-containing products | A product mapping from the AI is refused when the product name names an allergen the ingredient does not have, or when the pack size disagrees with the name. Planning also drops real products whose names name a household allergen. | backend/src/domain/productChecks.ts, backend/src/ai/agents.ts, backend/api/cron/normalize.ts |
| AI-BOA-3 | Text any signed-in user submits is fed into the maintenance Claude agent, which can edit code, run it, push and fetch arbitrary URLs with a write-scoped token | The maintenance agent receives counts only, never text a user wrote. It holds a read-only token and cannot push; a separate job with no code execution opens its pull requests. | backend/scripts/ops/incidents.ts, backend/scripts/ops/collect-incidents.ts, .github/workflows/maintenance.yml |
| ANDROI-1 | Android ticks the GDPR Art. 9 allergy consent box automatically and never stores the consent | The allergy consent box starts unticked, is never ticked for the user, and the consent is recorded on the server before allergies are saved. | android/…/ui/screens/OnboardingScreen.kt, android/…/data/PreferencesWrite.kt, android/…/data/Repositories.kt |
| BILLIN-1 | Deleting the account within 48 h of the first payment never refunds it; the webhook then fails on every retry with a foreign-key violation | The 48-hour guarantee is applied from Stripe's own data when the account no longer exists, and the webhook acknowledges the event instead of failing on the missing user. An already refunded charge counts as refunded. | supabase/functions/stripe-webhook/logic.ts, supabase/functions/stripe-webhook/index.ts |
| CI-CON-1 | Maintenance agent reads user-written ticket text while its tool allowlist allows running arbitrary code, with a write-scoped GitHub token in reach | Same fix as AI-BOA-3: counts only, read-only token, pull requests opened by a separate job that cannot run code. | .github/workflows/maintenance.yml, backend/scripts/ops/incidents.ts |
| INGEST-1 | Rule matcher maps products that contain extra allergens to allergen-free ingredients, and the grocery list then buys them (allergy safety fails open) | The rule matcher leaves a product unmapped when its name names an allergen the ingredient lacks. The Python allergen list is kept equal to the backend's by a test. | scrapers/koshiyam_scrapers/matcher.py, scrapers/koshiyam_scrapers/allergens.py |
| PLANNE-1 | Baby/toddler menus drop the household's diet groups, so a vegetarian/halal/pescatarian child group can be served chicken or pork mince | Babies and toddlers in a diet group follow that group's rules (vegetarian, halal, pescatarian) as well as the household's. | backend/src/library/littlePlanner.ts |
| WEB-SE-1 | Recipe import runs catastrophic-backtracking regexes over up to 3 MB of attacker-controlled HTML (ReDoS), with no rate limit | Recipe import searches a page in linear time, reads at most 2 MB and scans the first million characters, checks every redirect hop and every address a host resolves to against private ranges, and stops each request after 8 seconds. | web/lib/recipeImport.ts, web/app/(bg)/app/api/recipes/import/route.ts |

### 2.3 Medium severity (29), all fixed

| ID | Problem found | What changed | Files |
|---|---|---|---|
| AI-BOA-4 | Chef, Nutrition and Structurer AI calls have no timeout inside 300 s functions; a killed menu run stays 'generating' forever and hides the free-plan button | One deadline per request: every AI call stops a minute before the function limit. A generation that runs out of time marks the menu failed, and a menu still "generating" after 10 minutes is failed and no longer blocks a new plan (API, web and Android). | backend/src/ai/client.ts, backend/src/ai/agents.ts, backend/api/plan/generate.ts, web/lib/menuUi.ts, android/…/data/remote/Models.kt |
| ANDROI-2 | Clearing the calorie target on Android leaves the old value in the database (null is dropped from the upsert) | Saving preferences writes every field explicitly, so clearing the calorie target clears it in the database. | android/…/data/PreferencesWrite.kt, android/…/data/Repositories.kt |
| ANDROI-3 | Android preference upsert skips the server's child-menu notice, children_months alignment and concurrency checks | Android preference saves follow the server's rules: the under-three notice is acknowledged first, children under one are entered in months, and a save does not overwrite what another device saved in the meantime. The store picker and the budget fix change only their own columns. | android/…/ui/screens/OnboardingScreen.kt, android/…/ui/screens/StorePickerScreen.kt, android/…/ui/screens/MenuScreen.kt, android/…/data/Repositories.kt, android/…/domain/Logic.kt |
| BACKEN-1 | Promotions endpoint UUID regex is missing a hyphen, so every real store id is rejected with 409 | The store id pattern accepts real ids (it was missing a hyphen). | backend/api/products/promotions.ts |
| BACKEN-2 | Swap paywall and quota are check-then-act with no lock: concurrent swaps bypass the free limit and corrupt the menu and shopping list | A swap claims a per-menu lease in the database; the free limit and daily limit are counted under that claim, so concurrent swaps cannot pass the paywall. | backend/api/menus/swap.ts, supabase/migrations/20261206090000_menu_swap_leases.sql |
| BILLIN-2 | The 48-hour refund window is measured when the webhook is processed, not when the customer cancelled | The 48-hour window is measured at the moment the customer cancelled (Stripe's canceled_at), not when the event is processed. | supabase/functions/stripe-webhook/logic.ts |
| BILLIN-3 | Nothing prevents a second live subscription: earlier Checkout sessions stay open and the webhook accepts a duplicate, so the user is charged twice | One live subscription per person: checkout sessions expire after 31 to 41 minutes, older open sessions are expired when a new one starts, and the webhook cancels and refunds a newer duplicate while keeping the older subscription. | backend/api/billing/checkout.ts, supabase/functions/stripe-webhook/logic.ts |
| BILLIN-4 | The one-trial-per-person rule fails open for non-card payment methods (Link, SEPA, PayPal...) and for web checkouts | Trials are card-only. Without a card fingerprint the one-trial rule cannot be checked, so the trial ends at once and the first period is charged. | supabase/functions/stripe-webhook/logic.ts, backend/api/billing/checkout.ts |
| BILLIN-5 | Changing a price in plans.ts never reaches Stripe: ensureCatalog skips existing lookup keys, so customers are charged the old amount while being shown the new one | The Stripe catalog follows plans.ts: a price whose amount or interval changed is replaced, the lookup key moves to the new price and the old one is retired. The customer portal offers the current prices. | backend/src/billing/setup.ts |
| BILLIN-6 | A 48-hour cancellation after a portal plan change refunds only the first small invoice, ends the newly paid plan immediately, and the API quotes the new plan's full price | A cancellation inside the window refunds the initial payment and every later payment on that subscription, and the API quotes the amount actually paid. | supabase/functions/stripe-webhook/logic.ts, backend/api/billing/cancel.ts |
| BILLIN-7 | supabase/config.toml does not disable JWT verification for stripe-webhook; a routine functions deploy makes the gateway reject every Stripe event | stripe-webhook is declared with verify_jwt = false, so a routine deploy keeps accepting Stripe's signed events. | supabase/config.toml |
| CI-CON-2 | stripe-webhook has no verify_jwt=false in supabase/config.toml, so a CLI redeploy turns on JWT checks and Stripe webhooks get 401 | Same fix as BILLIN-7. | supabase/config.toml |
| CI-CON-3 | Scraper env template and SETUP.md say to use the owner Postgres credential (bypasses RLS) on the stale aws-0 pooler host, not the restricted koshiyam_scraper role | The scraper template and the setup guide name the restricted koshiyam_scraper role and the correct pooler host. | scrapers/.env.example, scrapers/README.md, docs/SETUP.md |
| CI-CON-4 | Railway scraper deployment as documented ingests no prices: the image runs with no --sources and the code default is 'tinyfish' | The scraper image names its sources explicitly, and the setup guide matches. | scrapers/Dockerfile, docs/SETUP.md |
| CI-CON-5 | Documented web dev setup (`cp .env.example .env.local`) sets an empty Supabase anon key; `??` keeps the empty string, so the proxy throws and `/`, `/app` and `/admin` return 500 | Blank public Supabase settings fall back to the project defaults instead of breaking every page. | web/lib/config.ts |
| DATABA-1 | Blocking an account does not cut off direct database access: is_blocked() is never enforced and role helpers ignore blocks and revoked sessions | A blocked account loses its roles at once and cannot write forum, store-request, media, recipe-draft or profile data, even with a token issued before the block. A blocked moderator can no longer read abuse reports. | supabase/migrations/20261206100000_access_hardening.sql |
| DATABA-2 | Household SELECT policy on menus forces a full-table scan with a per-row SECURITY DEFINER call for every RLS-only menus query | Menus and shopping lists are read through an index: the household check runs once per query instead of once per row. | supabase/migrations/20261206100000_access_hardening.sql |
| DATABA-3 | config.toml does not disable JWT verification for the stripe-webhook Edge Function (only tinyfish-ingest is configured) | Same fix as BILLIN-7. | supabase/config.toml |
| INGEST-2 | Documented Railway runner cannot build (Python 3.10 base vs requires-python >=3.11) and its default command ingests no prices | The scraper image uses Python 3.12 with the matching Playwright and ingests explicit sources. | scrapers/Dockerfile |
| INGEST-3 | Glitch-price quarantine and baseline refresh run only after unbounded best-effort geolocation crawls; a slow third-party host or any exception skips them | Glitch-price quarantine and baseline refresh run before the best-effort store mapping, which can no longer fail a run. | scrapers/koshiyam_scrapers/run.py |
| INGEST-4 | tinyfish-ingest accepts calendar-invalid dates by regex only; Postgres ::date then aborts the whole run and it is reported as a 503 outage | The intake refuses impossible calendar dates with a clear answer, and a date error from the database is reported as a bad request, not an outage. | supabase/functions/tinyfish-ingest/dates.ts, supabase/functions/tinyfish-ingest/index.ts |
| PLANNE-2 | AI-written plan notes are never allergen-checked before they are saved and shown | Tips written by the AI are dropped when they name a household allergen or an excluded food. | backend/src/domain/safety.ts, backend/src/planner/generate.ts |
| PLANNE-3 | Allergen keyword lists miss generic and common Bulgarian words (ядки/nuts, шаран, пъстърва, козунак, айрян, кефир) | The allergen word lists cover more fish, dairy, cereal, breaded and plural nut names, matched as whole words. | backend/src/domain/safety.ts |
| PLANNE-4 | Stale-chain baseline offers lack soldByWeight, so the planner buys whole kilograms/litres of spices and garlic | Baseline estimates are bought by weight, so a pinch of spice costs the 100 g minimum, not a whole kilogram. | backend/src/planner/data.ts |
| PLANNE-5 | Swap reconciliation ignores the freezer rule, so valid swaps using fresh meat/fish later in a trip are rejected as "late" | Swaps use the same freezer rule as the shopping list: fresh meat or fish frozen on shopping day keeps for the whole trip. | backend/src/domain/swap.ts |
| PLANNE-6 | Promotion and composed-meal bonuses in the library planner's cost function are unreachable after an early return | The promotion and composed-meal bonuses now take part in the library planner's cost function. | backend/src/library/planner.ts |
| PLANNE-8 | saveSwap read-modify-write of menus.plan has no concurrency guard; concurrent swaps lose updates and corrupt the grocery list | Same lease as BACKEN-2: one swap per menu at a time, so two swaps cannot overwrite each other's plan or shopping list. | backend/api/menus/swap.ts, backend/src/planner/swap.ts, supabase/migrations/20261206090000_menu_swap_leases.sql |
| WEB-CL-1 | Two of three sign-out buttons and account deletion leave the encrypted offline menu, shopping list and key on the device | Every sign-out and account deletion clears this device's cached pages, offline data and key. The service worker never caches signed-in pages. | web/components/AuthNav.tsx, web/components/AccountSettings.tsx, web/components/OfflineSignOut.tsx, web/app/(bg)/app/sign-out/route.ts, web/app/(bg)/app/api/account/route.ts, web/lib/userApi.ts |
| WEB-SE-2 | Founder dashboard upstream calls have no timeout, and failures crash whole admin pages (no error boundary, unguarded server actions) | Dashboard calls to the API have a timeout, and an admin page shows its own error instead of crashing. | web/lib/dashboard.ts, web/app/(admin)/admin/error.tsx, web/app/(admin)/admin/page.tsx |

### 2.4 Low severity (23), all fixed

| ID | Problem found | What changed | Files |
|---|---|---|---|
| AI-BOA-5 | Blog research text can break out of its <untrusted_source> fence because HTML entities are decoded after tags are stripped, and passing articles are auto-published | Text from scraped pages and tickets is decoded first and then fenced, so it cannot close its own fence before it reaches a writing agent. | backend/src/blog/writer.ts |
| AI-BOA-6 | Operation Swarm legal probe matches any bracket in the Next.js RSC payload, so the launch-blocking legal gate can never pass | The legal-placeholder probe ignores scripts and styles, so the gate can pass when the pages are complete. | backend/scripts/ops/swarm-core.ts, backend/scripts/ops/swarm-run.ts |
| ANDROI-4 | QR pairing cancels every WorkManager job and never reschedules it | Pairing reschedules the background work it cancelled, also when the pairing fails. | android/…/ui/screens/PairingScreen.kt |
| ANDROI-5 | A household member's 'report recipe' ticket always fails RLS because it carries the owner's menu_id | A recipe report carries the menu id only when the menu is the reporter's own, so a household member's report is accepted. | android/…/data/remote/Models.kt, android/…/ui/screens/MenuScreen.kt |
| ANDROI-6 | Unguarded startActivity for mailto and Custom Tabs crashes the app when no handler is installed | A missing browser or email app shows a message instead of crashing the app. | android/…/ui/components/Common.kt, android/…/ui/components/ReportIssue.kt |
| BACKEN-3 | Device pairing status returns 410 once the device has exchanged, so a successful pairing ends with an error on the web | Pairing status answers "exchanged" after the phone used the approval, and the web stops polling with a success. | backend/src/devicePairing.ts, web/components/DevicePairing.tsx |
| BACKEN-4 | Founder finance totals use .limit(10000), but PostgREST caps responses at 1000 rows, so all-time and YTD totals undercount silently | Founder finance totals read every ledger row in pages, past PostgREST's 1 000-row cap. | backend/src/adminApi.ts, backend/src/pagedRows.ts |
| BACKEN-5 | Brochure validity parser assigns the wrong year to a window that crosses New Year when it is read in December, and the brochure is dropped as expired | A brochure window without a year is dated nearest to today, also across New Year. | backend/src/brochures.ts |
| BILLIN-9 | claim_trial checks and then inserts without locking, so two accounts with the same card claiming at the same time both get a trial | claim_trial is serialized per card and device, so two accounts claiming with one card at the same moment cannot both get a trial. | supabase/migrations/20261206091000_claim_trial_atomic.sql |
| CI-CON-6 | Signed release pipeline never passes SENTRY_DSN, so every CI-built APK ships with Android crash reporting off | The release build receives the Android crash-report address, validated before use. | .github/workflows/ci.yml, .circleci/config.yml |
| CI-CON-7 | Check meant to stop a second publication cycle never matches the documented release PR, so each accepted release merge signs and opens another candidate PR | A merge that only records a published APK no longer publishes another one. | .github/scripts/apk-publication.py |
| CI-CON-8 | Two workflows use tag-pinned actions (one third-party) instead of commit SHAs, one has no permissions block, and one watches a deleted file | Third-party actions are pinned to commits, both workflows have a permissions block, and the dead path filter is gone. | .github/workflows/store-match-contract.yml, .github/workflows/android-store-picker.yml |
| DATABA-4 | recipes_published_read policy compares recipe_versions.recipe_id to its own id, so no recipe is ever visible to authenticated users | The policy compares the right column, so published recipes are readable by signed-in users. It lives in its own re-runnable migration because the catalog is installed late (see R-DB-1). | supabase/migrations/20261206101000_recipes_published_read.sql |
| DATABA-5 | Forum rate-limit trigger (SECURITY DEFINER) counts another user's rows before RLS WITH CHECK, leaking their private activity | A signed-in user writing a row for someone else is refused before the rate limit is counted, so the answer reveals nothing about that person. | supabase/migrations/20261206100000_access_hardening.sql |
| DATABA-6 | An invite created before the owner joins another household can still be redeemed, producing a member-of-a-member chain invisible in my_household() | An invite dies when its owner joins another household, and joining retires the joiner's own open invites. | supabase/migrations/20261206100000_access_hardening.sql |
| INGEST-5 | TinyFish polling aborts the whole staging run on one malformed poll response, discarding completed paid runs | A malformed poll answer is retried instead of ending the run, so completed paid runs are kept. | scrapers/koshiyam_scrapers/tinyfish.py, scrapers/koshiyam_scrapers/staged_ingestion.py |
| PLANNE-7 | upgradeQuality can move items to a shop that the consolidated list no longer uses, adding an extra store trip | A quality upgrade never moves an item to a shop the list does not already use. | backend/src/domain/grocery.ts, backend/src/planner/generate.ts |
| WEB-CL-2 | Service worker turns a successful JS chunk download into a network error when cache.put fails; the static cache is never pruned | The service worker returns the downloaded file even when caching it fails, and prunes its static cache. | web/public/sw.js |
| WEB-CL-3 | Generate and device-pairing proxies hardcode the production API host and ignore apiBaseUrl() | The generate and pairing proxies use the configured API origin. | web/app/(bg)/app/api/generate/route.ts, web/app/(bg)/app/api/pair/route.ts |
| WEB-CL-4 | Browser CSP hardcodes the Supabase host while the client Supabase URL can be overridden by env | The content security policy follows NEXT_PUBLIC_SUPABASE_URL, so a staging project's sign-in is not blocked. | web/next.config.ts |
| WEB-CL-5 | Unreferenced placeholder /offline page with a hidden no-op button and copy describing a setting that does not exist | The offline page describes what the app really keeps offline; the dead button is gone. | web/app/(bg)/offline/page.tsx |
| WEB-SE-3 | Menu generation and QR pairing proxies hardcode the production API, ignoring API_BASE_URL | Same fix as WEB-CL-3. | web/app/(bg)/app/api/generate/route.ts, web/app/(bg)/app/api/pair/route.ts |
| WEB-SE-4 | Admin auth callback creates a session from a GET token_hash link (login CSRF the user-app callback explicitly prevents) | An emailed admin link shows a confirmation page first; only a same-origin POST with a matching one-time token opens the session. That page gets a script-free policy, and its referrer is the bare site address without the token (see WEB-R1). | web/app/(admin)/admin/auth/callback/route.ts, web/next.config.ts |

### 2.5 Problems found after the audit (40)

**A. Second review of the fixes (17)**

| ID | Severity | Problem found | What changed | Files |
|---|---|---|---|---|
| BACKEN-R1 | high | Checkout could hand back a session that had already expired: choosing plan A, then B, then A again inside ten minutes repeated the first idempotency key, and Stripe answered with its stored copy of the first session. | The session is read live after it is created. A dead one is replaced under a new key; a completed one answers "already subscribed". | backend/api/billing/checkout.ts |
| BACKEN-R2 | medium | A swap could rely on freezing fresh meat, but the "freeze on shopping day" note never reached the saved plan. | The saved plan's freezer note is rebuilt on every swap: added, rewritten or removed to match what now waits past its fridge life. | backend/src/domain/grocery.ts, backend/src/domain/swap.ts, backend/src/planner/swap.ts |
| BACKEN-R3 | low | A price changed and changed back within a day got Stripe's stored answer for the first price, then the current price was retired: no active price was left. | The idempotency key names the price being replaced, and the old price is retired only after a live read shows its successor. | backend/src/billing/setup.ts |
| BACKEN-R4 | low | Plan generation read a failed count of running or daily plans as zero, so the limits failed open. | A failed count is an error; no plan starts. | backend/api/plan/generate.ts |
| DATABA-R1 | medium | The recipes read-policy fix was skipped where the catalog is absent (production), and the later catalog install would recreate the broken policy. | The fix is its own re-runnable migration. The recovery runbook, its evidence gate and the CI simulation apply it again after the catalog and check that a published recipe is readable. | supabase/migrations/20261206101000_recipes_published_read.sql, .github/scripts/recipe_catalog_recovery_gate.py, .github/scripts/check_recipe_catalog_migrations.py, ops/windows/README-recipe-catalog-recovery.md, .github/workflows/ci.yml |
| DATABA-R2 | medium | The duplicate-subscription refund and the 48-hour refund shared one idempotency key but sent different parameters. Stripe rejects that, and the webhook would fail on every retry. | Every path sends the same request for an invoice, and the duplicate's refund is recorded on its row so its own "deleted" event does not ask Stripe again. | supabase/functions/stripe-webhook/logic.ts |
| DATABA-R3 | low | Two joins at the same moment could still leave a household member owning a household. | Joins that involve the same person run one after another. A two-session test proves both orders. | supabase/migrations/20261206100000_access_hardening.sql, supabase/tests/join_household_race.sh |
| DATABA-R4 | low | The access test still passed with 21 of the 22 block policies removed. | The test checks every policy by name and kind, and exercises what only the policies stop: a blocked administrator, a blocked account's own profile, a blocked reader of abuse reports. | supabase/tests/access_hardening.sql |
| DATABA-R5 | low | When the initial invoice had no card payment to refund, the subscription was cancelled at once and recorded as refunded. | Nothing is cancelled or recorded when no money went back; the subscription runs to period end as before. | supabase/functions/stripe-webhook/logic.ts |
| WEB-R1 | medium | An e-mailed sign-in link that carries a token hash could never be confirmed. The confirmation page was served with `Referrer-Policy: no-referrer`; a browser then posts the page's form with `Origin: null`, and the callback refuses any origin but the site's own. The user page has this on `main` (the live site still does); the founder page got it from this work's own fix. | Both pages send `strict-origin`: the Origin header is kept and the Referer is the bare origin, without the one-time token. The route and the site-wide rule send the same value, checked in a real browser. | web/lib/confirmationPage.ts, web/app/(admin)/admin/auth/callback/route.ts, web/app/(bg)/app/auth/callback/route.ts, web/next.config.ts |
| WEB-R2 | low | Recipe import failed on a page whose text changes length when lower-cased (a Turkish capital İ before the recipe block): positions found in the lower-cased copy were used on the original. | Only ASCII letters are lower-cased, so both copies keep the same positions. | web/lib/recipeImport.ts |
| WEB-R3 | low | `/app/sign-out` answered any POST with `Clear-Site-Data`, so another site could wipe a signed-in user's offline shopping list and unsent ticks. | The route clears stored data and signs out only for the site's own form. A post from another site gets a plain redirect. | web/app/(bg)/app/sign-out/route.ts |
| WEB-R4 | low | The founder dashboard kept showing "The change was not saved" after a later change succeeded, because only a failure changed the address. | Every dashboard action ends with a redirect: to the plain page after a success, to the page with the notice after a failure. | web/lib/dashboardChange.ts, web/app/(admin)/admin/page.tsx |
| PLANNE-R1 | medium | A product name that mixes alphabets inside a word ("opexи" with Latin o, p, e, x) passed the allergen name check in the rule matcher and in the planner, so a walnut bread could be filed as plain bread and offered to a household avoiding nuts. | Names are searched both as written and with look-alike letters folded; a hit in either counts. | backend/src/domain/safety.ts, scrapers/koshiyam_scrapers/allergens.py, scrapers/koshiyam_scrapers/matcher.py |
| PLANNE-R2 | low | The new name check made two catalogue aliases unreachable: "доматена паста" (tomato paste) was read as pasta and "мая за хляб" (bread yeast) as bread. | A short list of ordinary phrases that are not allergens is removed from the name before the check, in the backend and the scrapers alike. | backend/src/domain/safety.ts, scrapers/koshiyam_scrapers/allergens.py |
| PLANNE-R3 | medium | The allergen word lists missed common Bulgarian word forms (млечен, сметанов, яйчен, фъстъчен, рибен, горчичен, хлебни), so such products and AI-written tips passed the filters. | The missing forms are listed. The backend and the scrapers read the same example names in their tests, and a test keeps the two lists equal. | backend/src/domain/safety.ts, backend/test/allergenNames.json, scrapers/koshiyam_scrapers/allergens.py |
| PLANNE-R4 | low | The maintenance agent's incident brief printed a requested city when the text merely looked like a place name. That field is free text any signed-in user can write. | The brief shows only cities the service already lists, in the service's own spelling. Anything else is counted as "other". | backend/scripts/ops/incidents.ts, backend/scripts/ops/collect-incidents.ts |

**B. Third review, Android and CI (13)**

| ID | Severity | Problem found | What changed | Files |
|---|---|---|---|---|
| CI-OPS-R1 | high | The job that publishes the maintenance agent's branches refused branches that change `.github/`, but the refusal failed open: a long list of changes, a non-ASCII file name, a file moved out of `.github/`, or `.github` replaced by a link all got through. | The publisher is a script with tests that run it against scratch repositories. It compares git objects, not file names, for `.github/`, `.circleci/`, `.claude/`, `.claude.json` and `.mcp.json`. | .github/scripts/publish-maintenance-branches.sh, .github/scripts/test_maintenance_publisher.py, .github/workflows/maintenance.yml |
| CI-OPS-R2 | medium | The checks read the branch by its short name while the push sent the full ref. A tag with the same name in the agent's bundle made them different commits. | Every check and the push use one pinned commit id. Tags in the bundle are never imported. | .github/scripts/publish-maintenance-branches.sh |
| CI-OPS-R3 | medium | An agent branch could rewrite `.circleci/config.yml` and still be pushed; CircleCI would run that configuration before any review. | `.circleci/` is refused like `.github/` (see CI-OPS-R1). | .github/scripts/publish-maintenance-branches.sh |
| CI-OPS-R4 | low | The packing step failed the daily run when the agent's branch had no commits, which is a normal outcome. | A branch without commits is left out; the run ends green with nothing to publish. | .github/workflows/maintenance.yml |
| CI-OPS-R5 | low | A failed pull request creation left a pushed branch that a re-run skipped for good, and dropped the remaining branches of that run. | A failure is counted, the loop continues and the job ends red. A re-run opens the pull requests that are missing. An existing branch is never moved. | .github/scripts/publish-maintenance-branches.sh |
| CI-OPS-R6 | low | `scrapers/.env.example` listed `DATABASE_HOST_OVERRIDE` twice (the empty second one wins in most loaders) and did not name `SCRAPER_USER_AGENT`. | One entry each. An empty `SCRAPER_USER_AGENT` keeps the default, and a test compares the template with the variables the code reads. | scrapers/.env.example, scrapers/koshiyam_scrapers/http.py, scrapers/tests/test_env_example.py |
| CI-OPS-R7 | low | The recipe-catalog migration check could lose its guard for a database without the catalog and its test would still pass; one of its checks compared two constants and could never fire. | A test pins the guard. The check that could never fire is removed. | .github/scripts/check_recipe_catalog_migrations.py, .github/scripts/test_recipe_catalog_migrations.py |
| CI-OPS-R8 | low | The APK publication test passed with the `docs/` prefix rule removed, so a change outside `docs/` could be classed as "publication only". | A test pins the prefix rule. | .github/scripts/test_apk_publication.py |
| ANDROI-R1 | high | On Android the settings editor kept the copy and the change time it loaded when the app started. The app's own later writes (stores, pantry, budget) moved the row's change time, so every later save in that session was refused as a conflict, with no reload and no way out of the editor. | The editor reads the row again each time it opens. After a conflict it shows the latest version to review and save again. A failed load shows Retry instead of an empty form, and Back or Cancel leaves the editor. The change time is checked before the consent is recorded. | android/…/ui/screens/OnboardingScreen.kt, android/…/data/Repositories.kt, android/…/data/PreferencesWrite.kt, android/…/MainActivity.kt |
| ANDROI-R2 | low | Against a database without the personalisation columns the app saved the settings but silently dropped a baby's age in months. The website tells the user. | The app says that the months were not saved before the form closes. | android/…/data/Repositories.kt, android/…/ui/screens/OnboardingScreen.kt, android/app/src/main/res/values/strings.xml, android/app/src/main/res/values-bg/strings.xml |
| ANDROI-R3 | low | The record that the parent read the under-three notice is written after the settings, and a failure to write it is ignored. The form itself cannot be finished without ticking the notice. | Not changed. The website does the same and its code states the rule: the record is evidence that the adult read the notice, and it never blocks the save (section 2.7). | none |
| ANDROI-R4 | low | The Android tests added earlier covered only pure helpers. They still passed with the repository and view-model fixes removed. | The app's unit tests grew from 59 to 124 (`main` has 44). The new ones drive the real database client against an in-memory server, the view models, the waiting loop and the API client. 36 deliberate breaks of the new rules were made one at a time, and each was caught by at least one test. | android/app/src/test/java/bg/koshiyam/app/ (data/, data/remote/, domain/, ui/components/, ui/screens/) |
| ANDROI-R5 | low | The app decided that a plan had stopped generating by comparing the server's start time with the phone's clock. With the phone clock ahead, a running generation was shown as failed after five seconds, and "Try again" answered with an error. | The app measures against the server's time, learnt from the API's answers. The wait on the menu screen and the background check that announces a finished plan follow the status the server reports, and "already generating" means keep waiting. | android/…/domain/ServerTime.kt, android/…/data/remote/Backend.kt, android/…/data/remote/Models.kt, android/…/ui/screens/MenuScreen.kt, android/…/work/Workers.kt |

**C. Found while fixing, merging and verifying (10)**

| ID | Severity | Problem found | What changed | Files |
|---|---|---|---|---|
| SMOKE-1 | low | Found by probing the built site: the admin confirmation page set its own script-free policy, but the site-wide headers replaced it. | The stricter policy comes from a rule for that path, placed after the site-wide rule. (Its referrer setting was corrected again in WEB-R1.) | web/next.config.ts, web/app/(admin)/admin/auth/callback/route.ts |
| MERGE-1 | medium | Found while merging `main`: the repository's new `.claude/settings.json`, meant for interactive sessions, was also loaded by both unattended agents in CI. It allows git, gh and npm without limits, wider than the tool lists the workflows set. | Both agents load only the workflow's own tool lists (`--setting-sources user`). | .github/workflows/maintenance.yml |
| ANDROI-S1 | medium | The Android screens kept what they had loaded for as long as the app stayed open, also across a sign-out. The next account paired on the same phone could be shown the previous account's settings form (allergies included), stores and subscription state. | Screen state belongs to one account: it is dropped at sign-out, and again if an account ever replaces another directly. Each visit of the settings form and the store picker reads its data again. | android/…/ui/components/AccountViewModels.kt, android/…/MainActivity.kt, android/…/ui/screens/OnboardingScreen.kt, android/…/ui/screens/StorePickerScreen.kt |
| ANDROI-S2 | low | The Android cancel dialog read the payment time with `Instant.parse`. Java before version 12 rejects the form the database sends (`+00:00`) there (JDK-8166138), and older Android versions carry that older library. On those the dialog would never say that cancelling inside 48 hours refunds the payment. The refund itself is decided by the server and was not affected. | One parser reads every form the server sends and does not depend on the Java version. The tests cover the forms. The failure itself could not be shown here: the tests run on Java 21, which accepts both forms, and no device was available. | android/…/domain/ServerTime.kt, android/…/domain/Logic.kt |
| ANDROI-S3 | low | The app gave up on a meal swap after 60 seconds; the server may work on one for 120. A slow swap was reported as failed and then still happened. | The app asks for 125 seconds for a swap. A test reads the server's limit from the backend source and fails if the app's wait is not longer. (On its own this changed nothing: see ANDROI-S5.) | android/…/data/Repositories.kt, android/…/data/remote/Backend.kt |
| ANDROI-S4 | low | The store picker showed ticks left over from an earlier visit that was closed without saving, as if they were the household's stores. | Every visit starts from the saved stores. Work a closed visit left running cannot write into the next one. The picker closes when its own state says the save succeeded, so a rotation during the save cannot lose the close. | android/…/ui/screens/StorePickerScreen.kt |
| ANDROI-S5 | high | The Android app hung up on every answer that took longer than ten seconds. Its network library has a limit of its own, ten seconds without a byte, which applies unless the app sets one, and the app set only the limits for the whole request (60 s) and for connecting. A meal swap (the server may work for 120 s) or an online product search (20 s) that took longer was reported as failed and then still happened on the server. The 125 seconds of ANDROI-S3 had no effect for the same reason. `main` has this too. | The app sets the limit between two bytes: 60 seconds for ordinary calls, 125 for a swap. A test runs the real network library against a local server that stays silent for 11 seconds before it answers a swap and a search. | android/…/data/remote/Backend.kt, android/app/src/test/java/bg/koshiyam/app/data/remote/BackendApiTest.kt |
| CI-TIME-1 | medium | The backend test job was red, on this branch and on `main`: two tests that plan a week on a 55 EUR budget took 5.4 seconds on the CI machine and hit the 5-second default limit. They need 2.2 to 2.6 seconds on a developer machine, so the job passed or failed with the load of the runner. The CircleCI check on the newest commit of `main` (a575f43, 10 December) is red for the same test; its run before that on `main`, on 3 December, was green. | The suites that plan whole weeks get the 30-second limit the repository's other whole-week tests already had. No test is skipped and no assertion changes. Shown by loading the test's processor: the unchanged tests fail 8 of 69 with the same timeout, the changed ones pass 69 of 69. Why a plan costs this much is in section 3.9. | backend/test/library.test.ts, backend/test/balance.test.ts |
| SCHEMA-1 | medium | Found by comparing production's schema with a database built from the repository: the migrations here did not rebuild what production has. Four records in production's migration ledger had no file: the favourite-products column on the settings, the staff marker on administrators, the regional reference prices table, and the removal of the price job's right to read a provider key from Vault. On a database built from the repository (CI, a new environment, a rebuild) the website could not save settings, because that route reads the favourite-products column first. The price job's code also still carried a fallback that read the key from Vault, which production had forbidden since 4 November. | The four migrations are recovered from production's own record, byte for byte, under production's version numbers; production needs nothing applied. A new database test in CI checks them and runs the price read on both forms of `current_offers`. Test administrators get a staff marker, as production requires. The unused Vault fallback is removed from the price job. The comparison, the query behind it and the three differences left are recorded. | supabase/migrations/20261104152337_isolate_scraper_provider_credentials.sql, supabase/migrations/20261105043718_regional_reference_prices.sql, supabase/migrations/20261105175439_owner_staff_audit_marker.sql, supabase/migrations/20261106205504_preferred_ingredients.sql, supabase/tests/production_parity.sql, six fixtures in supabase/tests/, .github/workflows/ci.yml, scrapers/koshiyam_scrapers/db.py, scrapers/koshiyam_scrapers/tinyfish.py, docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md, docs/release/schema_parity_signature.sql |
| CI-PUB-1 | high | Found while checking this report's statement about how the Android fixes reach phones. The job that builds the signed APK candidate, `publish-apk`, has been skipped on every push to `main` since commit `fc29ce2` (14 November), with every check green. `android-scope` is skipped on a push; `android` and `release-quality` carry on after it with `!cancelled()`; `publish-apk` had no status function, and GitHub skips such a job when any job up its `needs` chain was skipped. `fc29ce2` was merged while no check could run (section 3.9, item 10), so no run showed the change. In the five runs on `main` since CI worked again (26 November to 10 December) the job is skipped; the last run in which it worked is from 13 November. No signed candidate has been built from `main` since, so no Android fix could reach a release candidate. | The condition now names what the job requires: not cancelled, a push to `main`, and `success` from each of its nine jobs by name. A first version used `needs.*.result` and was proven wrong on GitHub's runner before it was relied on: in a job's `if` the wildcard also holds the skipped job further up, so the job stayed skipped; the form that names each job ran (proof runs 48985618315 and 48985805817 of a temporary workflow, since removed). A new checker with 17 tests fails CI when any workflow has this shape or when the publication condition is loosened, and it reports the workflow as it is on `main`. The first push to `main` after the merge is the real test (section 3.4). | .github/workflows/ci.yml, .github/scripts/check_workflow_needs.py, .github/scripts/test_workflow_needs.py |

### 2.6 Owner decision: repeated 48-hour refunds (BILLIN-8)

The 48-hour refund applies to the first payment of every new subscription. A person can therefore subscribe,
cancel within 48 hours for a full refund, and subscribe again, as often as they like. Each round gives about two
days of Premium and costs the Stripe fee. The Terms say "within 48 hours of your initial purchase" and do not
say "first ever".

This is a policy choice, so the code was left as it is. The two options:

- **Keep it** (current behaviour): generous and simple; the cost is bounded by Stripe fees.
- **Once per person**: record that the guarantee was used and refuse it on later subscriptions. This needs one
  small migration, a change in the webhook and a sentence in the Terms and the refund policy.

### 2.7 Left as it is, on purpose

- **The record that a parent read the under-three notice never blocks a save (ANDROI-R3).** It is written after
  the settings and a failure to write it is ignored, on Android as on the website, whose code states the rule:
  the record is evidence, and the form itself cannot be finished without ticking the notice.
- **A block covers community, staff-facing and profile data, not everything.** A blocked account can still
  withdraw consent, write a support ticket (the way to contest a block), and manage its own household, menus and
  lists, including the three household functions (create an invite, join, leave).
- **`ruff format --check` is not enforced in CI** (scraper files differ from the formatter). CI runs
  `ruff check`, which passes. Reformatting is cosmetic and was kept out of this change.
- **An initial invoice with no card payment** (settled outside Stripe's card flow) is not refunded automatically
  and the subscription then runs to period end. Checkout is card-only, so this needs a manual action in Stripe
  to happen at all; the cancel endpoint may still tell that customer a refund is pending.
- **The Android app still contains its e-mail and Google sign-in code, which no screen reaches.** Pairing by QR
  code is the only sign-in today. The code was left because Google sign-in is an open owner item (A01), not
  because it is in use.

---

## 3. Launch readiness report

### 3.1 Verification results

*(revised)* What follows is the verification of 12 December. The recipe-only change was verified on 23 December;
its results are in section 4.6.

The product code was verified at commit `a2fa40f`, in this session on 12 December. Three commits after it
change one CI workflow and add a CI checker with its tests (CI-PUB-1), ending at `96bb99b`. The last commit
adds this report and a note in the launch checklist, and removes the temporary proof workflow. The CI script
tests, the workflow checks and the secret scan were run again on the final tree.

| Check | Command | Result |
|---|---|---|
| API types | `cd backend && npm run typecheck` | exit 0 |
| API tests | `cd backend && npm test` | 95 files, 721 tests, all passed |
| Web types | `cd web && npm run typecheck` | exit 0 |
| Web tests | `cd web && npm test` | 68 files, 376 tests, all passed |
| Web production build | `cd web && npx next build` | exit 0 |
| Scraper lint | `cd scrapers && ruff check koshiyam_scrapers tests tools` | All checks passed |
| Scraper tests | `cd scrapers && pytest -q`, without and with a migrated database | 346 passed, 12 skipped without a database; 358 passed, 0 skipped with one |
| Database: every migration on an empty database | all 62 files in order, PostgreSQL 16 with PostGIS | all 62 applied without error |
| Database tests | `supabase/tests/*.sql` and `*.sh` | 18 passed, 0 failed (16 SQL tests, 2 race scripts) |
| Late recipe catalog install | as CI simulates it, then the read-policy fix and its tests | passed |
| Backup and restore of the test database | `pg_dump`, `pg_restore`, then four tests on the copy | passed |
| Production schema against a replay | `docs/release/schema_parity_signature.sql` on both, read-only | tables, constraints, indexes, policies, triggers, types and privileges identical; 4 of 54 functions differ, as recorded (section 3.3) |
| Edge Functions types | `deno check` on both functions | exit 0 |
| CI scripts | `python3 -m unittest discover -s .github/scripts` | 71 tests, OK |
| Secret scan | `python3 .github/scripts/check-secrets.py` | 846 files, 0 secrets |
| Secrets in what became public | a scan of all 258 branches and 312 pull request heads (1,925 commits, 4,107 file versions of which 59 binary ones were not read, the commit messages), of 1,378 issue, pull request and comment texts, of the latest run log of the six workflows that hold production secrets, and of the logs of the three runs in which the signing job ran | no key, token, private key, keystore, env file or password in an address; the only key-shaped values are test fixtures |
| Android unit tests | `./gradlew :app:testDebugUnitTest :app:testReleaseUnitTest` | 124 tests in each variant, 0 failures |
| Android mutation checks | one rule broken at a time, the tests must notice | 36 of 36 caught |
| Android release lint | `./gradlew :app:lintRelease` | 0 errors, 70 warnings |
| Android builds | `:app:assembleDebug`, `:app:assembleRelease` (minified, unsigned) | both built |
| Workflow files | every `.github/workflows/*.yml` and `.circleci/*.yml` parses | all 14 parse |
| Workflow job conditions | `python3 .github/scripts/check_workflow_needs.py`, here and on the workflow files of `main` | passes here; on `main` it reports `publish-apk` |
| Publication condition on GitHub's runner | a temporary workflow in this pull request, with push and pull request swapped | run 48985805817: the condition ran after a skipped job two levels up, and refused a skipped job it needs. Run 48985618315 showed the wildcard form skipped |
| Workflow lint | `actionlint` 1.7.12 with shellcheck 0.11.0 and pyflakes, on all twelve workflow files (14 December) | no findings in `ci.yml` or in ten others. Four messages in `scrapers.yml`, none a defect: the call from `kzp-prices.yml` passes one secret and the file names three more, which that call's `--kzp-only` run does not read; and shellcheck questions a comma inside an array element that is meant to be one argument |
| CI on the pull request head | GitHub Actions and CircleCI | on `96bb99b`, the last commit before the one that adds this report: all 13 GitHub Actions jobs passed, and so did the nine jobs of CircleCI's `verify` workflow. `publish-apk` is skipped on a pull request, as it must be, and the Supabase Preview check reports "skipped". The two CircleCI checks named `gha` are not counted (section 3.9, item 11). The result for the last commit is on the pull request |

Runtime checks on the built website (`next start`, then curl and a headless browser):

- **The build as it ships** (81 checks, all passed): every address in the site's own sitemap and the sign-in pages answer
  200. `/app` and `/admin` redirect to sign-in when signed out. Signed-out POSTs to six `/app/api/*` routes answer
  401 and a cross-origin POST answers 403. The home page carries the security headers: a content security policy
  without `unsafe-eval`, no framing, `nosniff`, a referrer policy and a permissions policy.
- **E-mailed links:** both confirmation pages show a form with a one-time token in an HttpOnly, SameSite=Lax
  cookie limited to that path. A wrong or missing token, a cross-site request and a script-like token are
  refused. The pages are served with `default-src 'none'` and `Referrer-Policy: strict-origin`.
- **Signed in, against local stand-ins for the sign-in service** (49 checks, all passed), in a real browser: a user
  follows a confirmation link and lands signed in. Another site's post into sign-out or into the confirmation is
  refused and changes nothing. The site's own sign-out answers with `Clear-Site-Data: "storage"` and revokes the
  session. An expired link opens no session. The founder's link opens the dashboard, and any other account that
  follows a founder link gets no session.
- **Pages in a headless browser** (32 addresses at two widths, 64 loads, none with a problem):
  no page errors, no policy violations, no failed requests of the site's own, no sideways scrolling at 375 px or
  1440 px. Requests for the Speed Insights script are not counted: only Vercel serves it (section 3.9, item 6).

### 3.2 Not verified here

| Not verified | Why | Who can |
|---|---|---|
| Live Stripe: checkout, renewal, refund, webhook delivery | No Stripe account access; production has 0 subscriptions and 0 Stripe events, so billing has never run live | Owner, in test mode first (checklist B03, B05) |
| Google sign-in and e-mail delivery | Provider settings are the owner's | Owner (A01, A02) |
| The Android screens | No emulator or device here. The Android changes are verified by 124 unit tests, the mutation checks, lint and both builds, not by using the app | Owner and testers (A06) |
| A signed APK | The signing key exists only in the `android-release` environment. The publication job builds the signed candidate after the merge | Seen at the merge, then owner and testers (R05 to R07) |
| The publication job on a real push to `main` | It runs only there. Its condition was proven on a pull request with the two events swapped | Seen at the merge: `publish-apk` must run, not be skipped (section 3.4) |
| Scraper Docker image build | No Docker daemon here; the Dockerfile was changed and is covered by a test of its text, not built | CI or the owner |
| The website on Vercel | Vercel built a preview of the website for commit `a2fa40f`, the last one that changes product code, and reports it ready. It is behind Vercel's sign-in, so it was not opened from here. The API project builds no previews. Production deploys at merge. *(revised)* On 23 December both projects built previews from this branch and report them ready: the website at `fe752c0`, the last commit that changes `web/`, and the API at `9490d92`. A project skips a commit that does not touch its folder. The previews are behind Vercel's sign-in and were not opened | Owner |
| Older workflow logs, build artifacts and commits that no branch or pull request holds any more | Too many to read, or not listable; all are public now | Owner, if a secret was ever printed or pushed and removed: rotate it |
| PostgreSQL 17 locally | The local server is PostgreSQL 16; CI runs the same steps on 17 | CI |
| E-mailed sign-in on the live site | Needs this pull request deployed and a real e-mail | Owner, after the merge |
| *(revised)* Version 1.4.0 of the Android app against the recipe-only API | No device or emulator here. The service still answers the routes that version calls and still writes the columns it reads, with neutral values where prices were; that is checked by tests of those routes and of what is stored, not by running the app | Owner and testers |
| *(revised)* TinyFish monitors and scheduled runs | The TinyFish account's monitors were not read in this session | Owner (section 3.7, step 18) |

### 3.3 Production state, read-only, 12 December 2026

Read at about 13:45 UTC with catalogue and count queries. Nothing was written.

- PostgreSQL 17.11. 54 public tables, all with row level security. 57 migration records, most under production's
  own version numbers.
- 6 users, 1 administrator, 0 blocked accounts, 0 subscriptions, 0 Stripe events. 44 menus, 28 of them ready and
  none in progress.
- 1 333 stores, 20 250 products, 81 ingredients. The last successful price run ended on 11 December at
  14:50 UTC; all ten chains count as fresh. No price run failed in the last 48 hours.
- **Not in production:** the four migrations of 6 December from this pull request, and the two recipe catalog
  migrations (`20261105090000`, `20261105091000`; the catalog tables do not exist, issue #182).
- A replay of the repository now matches production in tables, columns, constraints, indexes, policies, triggers
  and privileges. Three differences are recorded and left: the `current_offers` function has 15 columns in
  production and 16 in a replay (menus are priced through `current_offers_v2`, which works on both and is now
  tested on both), three function bodies differ in comments only, and the ledger's version numbers differ from
  the file names, so `supabase db push` and the Supabase Preview check cannot be used.
- The live API answers its health check. Its version endpoint reports APK `1.4.0+1067.7c54b4f`.
- Four requests went to the live site: the health check, the version endpoint, and the two e-mail confirmation
  addresses with a made-up token. The user address showed its confirmation page. The founder address still
  verifies a token on a plain GET in the deployed code (finding WEB-SE-4, fixed in this pull request), so that
  one request reached the sign-in service, which refused the made-up token. It changed nothing.
- Vercel, names and targets only, no values read: no secret of either project is available to Preview builds.
  The API project sets no `WEB_APP_URL`, `STRIPE_REQUIRE_TOS`, `PLANNER`, `AI_PROVIDER` or `SENTRY_DSN`, so the
  defaults in code apply, and the API reports no errors to Sentry. The website project still has `ADMIN_EMAILS`,
  which nothing reads.

**Read again on 22 and 23 December** *(revised)*, with count queries and text searches. Nothing was written.

- 57 migration records, as before. The four migrations of 6 December are still not applied.
- 13 users, 1 administrator, 0 subscriptions, 0 Stripe events. 55 menus, 39 of them ready and none in progress;
  the newest was made on 21 December.
- 7 households have saved settings. All 7 have chosen shops, 2 have declared an allergy (they are refused a
  menu, item 1 at the top) and 1 has the retired goal "lower bill", which is now read as "balanced".
- 0 loyalty cards and 0 requests for a missing shop are stored.
- 28 published blog posts: 22 shipped with the repository and 6 written by the blog agents. The seed step will
  add 2 and rewrite 10 of the shipped ones at the merge (item 3 at the top).
- The ready menus hold 263 stored notes. 132 of them speak of promotions, prices, the budget, chosen shops or
  foods at home. The website now shows 131 notes unchanged, shortens 4 and leaves 128 out (section 4.2).
- Three requests went to the live site on 23 December: the health check, the version endpoint and the headers of
  the home page. The health check still reports price freshness for ten chains, because production runs `main`;
  the version endpoint reports `1.4.0+1067.7c54b4f` as before; the home page still sends `geolocation=()`. No
  request went to the founder sign-in address. A local run of the built website also read the published blog
  posts from production through the public key, as any visitor's page load does.

### 3.4 Deployment order

**Migrations first, then merge.** Vercel deploys the API and the website when the pull request merges. The four
migrations work with the code that is deployed today, so applying them first is safe. Checked against `main`:
the deployed code reaches the changed functions in three places only. The Stripe webhook calls `claim_trial` and
the Android app calls `join_household`; both keep their parameters and return value. The forum pages insert rows
under the signed-in user's own id, which the new forum check requires.

**Step 1. Apply four migrations (owner).** Production keeps its own migration version numbers, so
`supabase db push` would not match. Apply each file's SQL in this order, in the Supabase SQL editor or with the
Supabase `apply_migration` tool, using the name shown:

| Order | File | Name | What it does |
|---|---|---|---|
| 1 | `supabase/migrations/20261206090000_menu_swap_leases.sql` | `menu_swap_leases` | One swap per menu at a time; limits counted under the claim |
| 2 | `supabase/migrations/20261206091000_claim_trial_atomic.sql` | `claim_trial_atomic` | One trial per card, also when two accounts claim at once |
| 3 | `supabase/migrations/20261206100000_access_hardening.sql` | `access_hardening` | Blocked accounts, indexed household reads, forum rate limit, invites |
| 4 | `supabase/migrations/20261206101000_recipes_published_read.sql` | `recipes_published_read` | Recipes read policy; does nothing until the catalog exists |

No table, column or row is removed. File 3 replaces three functions and three household policies in place and
adds the rest. It is not re-runnable (it creates 22 policies without a guard), so run it once. File 4 can be run
any number of times.

A read-only look at production on 12 December (14:14 UTC) found what the four files need: all 15 tables and 19
columns they use, the three policies and four functions they replace (same parameters and return types), and
none of the objects they create. CI applies the same four files to a database without the recipe catalog, which
is production's state, on every run.

**Do not apply the four recovered files** (`20261104152337`, `20261105043718`, `20261105175439`,
`20261106205504`). Production ran them in November; they are in the repository so that a rebuilt database matches.

**Step 2. Deploy the Edge Functions (owner).**

```bash
supabase functions deploy stripe-webhook --project-ref vrmcostsvticqtyqycky
supabase functions deploy tinyfish-ingest --project-ref vrmcostsvticqtyqycky
```

`supabase/config.toml` sets `verify_jwt = false` for both, which Stripe's signed calls need.

**Step 3. Merge pull request #340** once CI is green on its head. Vercel builds `backend/` and `web/`.
*(revised)* The merge also starts the APK candidate job and the blog steps named at the top of this report
(item 3). The price jobs no longer start.

On the merge's CI run, look at `publish-apk`. It must run, not be skipped: that is the first real run of the
corrected condition. If it fails, its log names the step. One thing can have changed since it last ran on
13 November: `APK_PUBLISH_TOKEN` is an expiring token (the guide says so), and an expired one fails the last
step; renew it and re-run the job. No failure in this job publishes anything; the download stays as it is.

**Step 4. Check.**

```bash
curl -s https://api.koshiyam.app/api/health
curl -s https://api.koshiyam.app/api/version
curl -sI https://koshiyam.app/ | grep -i permissions-policy
T=$(printf 'a%.0s' {1..64})
curl -sI "https://koshiyam.app/app/auth/callback?token_hash=$T&type=signup" | grep -i referrer-policy
curl -sI "https://admin.koshiyam.app/admin/auth/callback?token_hash=$T&type=magiclink" \
  | grep -i -E "^HTTP|content-security-policy|referrer-policy"
```

What changes with this deployment, as read from the live site on 12 December:

| Command | Before | After |
|---|---|---|
| 3 | `geolocation=()` | `geolocation=()` *(revised: unchanged; the shop finder that needed the location is removed)* |
| 4 | `no-referrer` | `strict-origin` |
| 5 | `303`, the site-wide policy | `200`, `default-src 'none'`, `strict-origin` |

Run command 5 only after the deployment: until then the founder address passes any token it is given to the
sign-in service. Then request one sign-in e-mail and follow its link to the end.

*(revised)* For the recipe-only change, also after both deployments:

```bash
curl -sI https://koshiyam.app/broshuri  | grep -i -E "^HTTP|^location"   # 307 to /
curl -sI https://koshiyam.app/app/cards | grep -i -E "^HTTP|^location"   # 307 to /app
curl -s  https://koshiyam.app/blog | grep -c "КоШиЯм вече е само за менюта и рецепти"   # at least 1 once the blog workflow has run
```

Then, signed in as a household without allergies, make one menu and open its list: ingredients with amounts, no
prices and no shops. If the first try is refused with "choose at least one store first", the API was not deployed
yet; try again (item 9 at the top).

**Later, when the recipe catalog is installed (issue #182):** follow
`ops/windows/README-recipe-catalog-recovery.md`. After the two catalog files, run
`20261206101000_recipes_published_read.sql` again. The catalog file recreates the broken read policy; without
that third step signed-in users see no recipes. The evidence gate refuses a recovery that leaves it out.

### 3.5 Environment variables

Templates: `backend/.env.example`, `web/.env.example`, `scrapers/.env.example`. Set real values only in the
host's settings.

**API (Vercel project `koshiyam-api`)**

| Variable | Needed | Notes |
|---|---|---|
| `SUPABASE_URL` | Required | |
| `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` | One required | Server-only. Mark as Sensitive. |
| `PUBLIC_BASE_URL` | Required | `https://api.koshiyam.app` |
| `CRON_SECRET` | Required | At least 16 characters. |
| `SUPABASE_ANON_KEY` | Other projects only | Defaults to this project's public key. |
| `STRIPE_SECRET_KEY` | For billing | Without it only the billing routes fail. |
| `STRIPE_REQUIRE_TOS` | Optional | *(revised)* Validated (`0` or `1`), but nothing reads it while checkout is disabled. |
| `APP_DEEP_LINK`, `WEB_APP_URL` | Optional | Default to `koshiyam://billing` and `https://koshiyam.app`. |
| `PLANNER`, `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_GATEWAY_API_KEY`, `AI_GATEWAY_MODEL` | Optional | The recipe library plans without any AI. |
| `AI_NORMALIZATION_ENABLED` | Optional switch | *(revised)* The product mapping is no longer scheduled. `1` lets a call made with the cron secret spend AI credit; leave it at `0`. |
| `QR_PAIRING_ENABLED`, `RECIPE_CATALOG_READ_API`, `BOARD_CMO_SCHEDULED` | Optional switches | Off unless set exactly as the template shows. Android sign-in needs `QR_PAIRING_ENABLED`. |
| `BOARD_BRIDGE_SECRET` | For the expert board | At least 32 characters; same value as the website's. |
| `TINYFISH_API_KEY` | Optional | *(revised)* Board research only. The online product search is retired (the route answers 410). |
| `MIN_APP_VERSION_CODE`, `LATEST_APP_VERSION_CODE`, `LATEST_APP_VERSION_NAME`, `APP_DOWNLOAD_URL` | Optional | Android update prompt. |
| `SENTRY_DSN` | Optional | Error reporting. Not set in production today. |

**Website (Vercel project `koshiyam-web`)**

| Variable | Needed | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Other projects only | Blank uses this project's public values. |
| `API_BASE_URL` | Optional | Defaults to `https://api.koshiyam.app`. `ADMIN_API_BASE_URL` is the older name and still works. |
| `BOARD_BRIDGE_SECRET` | For the expert board | Sensitive; production only. |
| `NEXT_PUBLIC_PLAY_STORE_URL` | Optional | Empty until there is a Play Store listing. |

The website holds no service key and no Stripe key. `ADMIN_EMAILS` is not read; it can be removed from Vercel.

**Supabase Edge Function secrets**

| Function | Secret | Notes |
|---|---|---|
| `stripe-webhook` | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Or Vault secrets `stripe_secret_key`, `stripe_webhook_secret`, which are read first. Until both exist the function answers 503 and Stripe retries. |
| `tinyfish-ingest` | `TINYFISH_INGEST_SECRET` | At least 32 characters; same value as the scrapers'. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase. |

**Scrapers (GitHub Actions secrets and variables)**

*(revised)* Collection is switched off. These are needed only for a run started by hand.

| Name | Kind | Notes |
|---|---|---|
| `DATABASE_URL` | Secret | The `koshiyam_scraper` role on the session pooler, never the `postgres` login. |
| `DATABASE_HOST_OVERRIDE` | Variable | Replaces only the host. |
| `TINYFISH_API_KEY` | Secret | The only source of the key for the price job: its database role cannot read Vault. |
| `GOOGLE_MAPS_API_KEY`, `TINYFISH_INGEST_SECRET` | Secrets | Optional features. |
| `PRICE_INGESTION_PROVIDER`, `SUPABASE_URL` | Variables | |
| `SCRAPER_USER_AGENT` and the other names in `scrapers/.env.example` | Workflow `env` or defaults | Tuning; the defaults apply when unset. |

**Android and release (GitHub Actions)**

| Name | Kind | Notes |
|---|---|---|
| `KOSHIYAM_KEYSTORE_BASE64`, `KOSHIYAM_KEYSTORE_PASSWORD`, `KOSHIYAM_KEY_ALIAS`, `KOSHIYAM_KEY_PASSWORD` | Secrets, environment `android-release` | The original signing key (checklist R02). |
| `APK_PUBLISH_TOKEN` | Secret | Opens the publication pull request. |
| `ANDROID_SENTRY_DSN` | Variable | Without it the APK reports no crashes; the build warns. |
| `GOOGLE_WEB_CLIENT_ID` | Variable | Google sign-in. |

**Operations agents (GitHub Actions)**

| Name | Kind | Notes |
|---|---|---|
| `ENABLE_PAID_MAINTENANCE_AGENT` | Variable | The maintenance agent runs only when this is `true`. |
| `ANTHROPIC_API_KEY` | Secret | Use a key reserved for this workflow, with a spend cap. |
| `MAINTENANCE_GH_TOKEN` | Secret | Opens the agent's pull requests from a job that cannot run code. |
| `SUPABASE_SERVICE_ROLE_KEY`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `AI_GATEWAY_API_KEY` | Mixed | Incident counts, board and swarm runs. *(revised)* `ENABLE_SWARM_SCRAPER_RETRY` is no longer read; the repository variable can be deleted. |

### 3.6 Webhooks and keys

*(revised)* Billing is off since pull request #351: checkout answers 410. The three Stripe rows apply only if
paid plans return.

| Item | Where | Value or action |
|---|---|---|
| Stripe webhook endpoint | Stripe dashboard, or `cd backend && STRIPE_SECRET_KEY=... npm run stripe:setup` | `https://vrmcostsvticqtyqycky.supabase.co/functions/v1/stripe-webhook`. The script creates the product, the three prices (8 EUR per week, 20 EUR per month, 200 EUR per year), the portal configuration and the webhook, and prints the signing secret once. |
| Stripe events | Same endpoint | `checkout.session.completed`, `customer.subscription.created`, `.updated`, `.deleted`, `.paused`, `.resumed`, `.trial_will_end`, `invoice.paid`, `invoice.payment_failed` |
| Stripe public details | Stripe settings | Terms `https://koshiyam.app/terms`, privacy `https://koshiyam.app/privacy`. Checkout refuses to open without the Terms. |
| Vercel cron | `backend/vercel.json` | Sends `Authorization: Bearer <CRON_SECRET>`. |
| Board bridge | API and website | The same `BOARD_BRIDGE_SECRET` on both. |
| TinyFish intake | Scrapers and Edge Function | The same `TINYFISH_INGEST_SECRET` on both. |
| Supabase Auth addresses | Supabase dashboard. It cannot be read from this session; `docs/DOMAIN_MIGRATION.md` records what the owner saved on 3 November. | Site URL `https://koshiyam.app`. Redirects `koshiyam://auth`, `https://koshiyam.app` and `https://admin.koshiyam.app/admin/auth/callback`. Supabase accepts every address on the Site URL's own host, so the website's `/app/auth/callback` needs no entry of its own. |
| Supabase e-mail templates | Supabase dashboard; not readable from this session | The callback pages accept both kinds of link: the default one, which passes through Supabase and arrives with a `code`, and a `token_hash` link straight to `/app/auth/callback` (users) or `/admin/auth/callback` (founder). Item 2 at the top says what fails on the live site today. |

Run `npm run stripe:setup` again after any price change in `backend/src/billing/plans.ts`: it replaces the
Stripe price and retires the old one. Existing subscribers keep the price they signed up for.

### 3.7 Owner steps from this work

1. Apply the four migrations and deploy the two Edge Functions (section 3.4), then merge.
2. After the deployment, send yourself one sign-in e-mail and follow it; check the e-mail templates (section 3.6).
3. Say where the dot. redesign is (item 5 at the top).
4. After the merge, handle the release candidate that `publish-apk` opens: test that exact APK, fill in
   `docs/release/acceptance.json` on its branch, and merge it, so that phones get the Android fixes (items 3
   and 4 at the top). On that pull request, confirm that GitHub refuses the merge while `apk-download` is red:
   in November it did not (section 3.9, item 10). Keep the repository public, or move to a paid plan before
   making it private again, so that the rules on `main` stay applied.
5. Check that the repository variable `ANDROID_SENTRY_DSN` is set. Without it the release build warns and the APK
   reports no crashes. Repository variables and secrets cannot be read from this session.
6. Decide who may merge into `main`. Today `main` requires a pull request and nine green checks but no approval
   (ruleset `exact-main`), and the repository allows auto-merge. No workflow in the repository merges anything;
   merges are made with the owner's account. On 13 November that account merged ten pull requests within one
   minute (18:46:39 to 18:47:39 UTC), so a tool that holds its token merges as well as a person does. If a
   person's review is wanted before every merge, require one approval from a second account: a rule that the
   owner's account may bypass does not bind a tool acting as the owner.
7. Give the maintenance workflow its own Anthropic key with a spend cap, set `MAINTENANCE_GH_TOKEN`, and create
   the label `maintenance-agent` (`gh label create maintenance-agent`). The label does not exist (read on
   12 December), and without it the agent's pull requests cannot be opened.
8. Decide BILLIN-8 (section 2.6).
9. *(revised)* No longer needed: the daily product mapping is not scheduled any more (it was: decide whether it
   may use the paid AI model).
10. A new administrator row needs a `staff_marker`: production has required one since 5 November. The
    instruction in the comment of `20261028001000_app_admins.sql` therefore no longer works as written. Use:

    ```sql
    insert into public.app_admins (user_id, staff_marker)
    select id, 'KYM-OWN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
    from auth.users where email = '<the administrator''s e-mail>';
    ```
11. Remove the unused `ADMIN_EMAILS` variable from the Vercel project `koshiyam-web`.
12. Rotate the Stripe test key that the checklist says was shared earlier (B01), if not done yet.
13. Decide what to do about the late scheduled jobs (section 3.9, item 1).
14. Remove the two extra CircleCI pipelines that mark every commit green (section 3.9, item 11; issue #216).
15. Optional: decide on the ledger reconciliation described in `docs/release/SUPABASE_MIGRATION_DRIFT_20261114.md`,
    and on removing the `MAINTAIN` privilege (`docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md`).

*(revised)* From the recipe-only change (section 4):

16. Decide whether households with a declared allergy or a gluten-free diet are served (item 1 at the top). To
    serve them, set `SERVES_ALLERGY_HOUSEHOLDS` to `true` in `backend/src/planner/allergyHold.ts` and
    `ALLERGY_HOLD_ACTIVE` to `false` in `web/lib/allergyHold.ts`. A test fails while the two disagree.
17. Read the changed clauses of the terms, the privacy policy and the EULA before the merge (section 4.2).
18. In the TinyFish account, pause any monitor or scheduled run that still collects prices or brochures.
19. Delete the repository variable `ENABLE_SWARM_SCRAPER_RETRY`. Nothing reads it.
20. Update the Android app, so that it no longer asks for shops and a budget or shows prices, cards and foods at
    home, and publish it. This is not started. Until then version 1.4.0 behaves as section 4.3 describes.
21. Look at one live blog post written by the blog agent on 20 December, "Колко чушки да купиш за три вечери"
    and its English version "How many peppers do you need for three dinners". It says: "If you see a bag of six
    on offer, think about what you'd cook with the spare two ... check how much four loose peppers would cost."
    Under the rule added in this change, a text that speaks of offers waits for a person. Withdraw it in
    `/admin/blog` if no such talk is wanted.
22. If the merge happens much later than 23 December, first change the date of the announcement post in
    `web/content/blog/seed.ts`. It is dated 21 December, and the seed step never changes a date once a post is in
    the database.
23. Optional, and only with your explicit approval because it deletes data: remove what the retired features
    stored (chosen shops, budgets and foods at home in the settings; the shop, product, price and brochure
    tables). Nothing reads them except version 1.4.0 of the app.

### 3.8 Open launch blockers (unchanged, owner-only)

From `docs/LAUNCH_CHECKLIST.md`, which stays the controlling list:

- **R02 to R07:** the release items. The checklist's text is older than the facts: CI built an APK signed with
  the pinned certificate and it was published on 13 November (commit `bd760bc`,
  `web/public/download/koshiyam.json`), and `main` has had the ruleset `exact-main` since 4 November, which
  did not stop merges in November (section 3.9, item 10).
  What remains is a tested and accepted candidate with its acceptance record (R05 to R07). Only the owner can
  tick these.
- **A01, A02:** Google sign-in configuration and a production e-mail sender.
- **A06:** two physical devices, fresh install and upgrade.
- **B01 to B08:** live Stripe activation, catalogue and webhook, the sandbox lifecycle run, one approved live
  purchase and refund, company details in the legal pages, the tax decision.
- **S03, S04:** monitoring with a named responder, and one restore of a real backup.
- **Issue #182:** the recipe catalog is not installed in production. The app works without it; the catalog read
  API stays off (`RECIPE_CATALOG_READ_API` unset).
- **Households with allergies** *(revised)*: refused until the owner decides how to serve them (item 1 at the
  top; section 3.7, step 16).
- **Design provenance** (item 5 at the top).

### 3.9 Observations, not changed

1. **Scheduled jobs start late.** Every scheduled workflow in this repository starts 7 to 17 hours after its set
   time, later each day, and some runs never start. Read from the run history on 12 December: the nightly price
   job (set for 00:00 UTC) started at 07:05, 07:41, 10:42, 10:56, 14:09 and 14:45 UTC on 6 to 11 December, and
   had not started by 13:50 UTC on 12 December; it did not run at all on 6 November, 14 November and 3 December.
   The operations swarm, set for every four hours, ran 12 times between 5 and 12 December. The brochure job
   (04:41 UTC) started between 13:42 and 21:22 UTC. The delay is on GitHub's side: the runs are created late.
   What it costs: prices are one snapshot older for most of the day, and a calendar day without a price run
   leaves the open-data chains without a valid price on the following day until that day's run, so menus made in
   that gap use estimates and say so. Health checks by the swarm come about twice a day instead of six times.
   Options, all the owner's: accept it; start the jobs from a second scheduler (CircleCI or a Vercel cron calling
   GitHub, which needs a token there); or let an official snapshot count for three days instead of two
   (`SNAPSHOT_VALIDITY_DAYS` in `scrapers/koshiyam_scrapers/sources/kzp.py`), a product choice.
   *(revised)* The price and brochure jobs are no longer scheduled (section 4.2), so what the delay cost in
   prices no longer applies. The lateness itself still affects the blog agents, the maintenance agent, the
   swarm and the pin check.
2. **A tight budget makes the planner work hard.** *(revised: no longer applies; the planner has no budget and
   builds no shopping lists while it searches.)* Planning one week on 55 EUR builds 32 to 36 thousand complete
   shopping lists while it searches. That takes 2.2 to 2.6 seconds on a developer machine and over 5 on a loaded
   CI runner, which is why two tests needed a longer limit (CI-TIME-1). Nothing fails in production because of
   it today; it is the first place to look if plans become slow.
3. **A comment and a constant disagree in the planner.** *(revised: no longer applies; `budgetPolicy.ts` and the
   promotion bonuses were removed with the price code.)* `backend/src/library/budgetPolicy.ts` says the bonus for
   a better protein is kept below one promotion's bonus, and quotes 0.12. Since commit `25145c8` (3 December) a
   promotion is worth 0.025, at most 0.065 for a meal, and a better protein up to 0.10. Which should win is a
   product decision; the code was not touched.
4. **Language on Android.** The app's default texts are English and Bulgarian is the `bg` variant, while the
   language it asks the server for is Bulgarian for every phone language except English
   (`currentLocale()` in `MainActivity.kt`). On a phone set to a third language, German for example, the app's
   own labels are English and the menus and server messages are Bulgarian.
5. **The launch checklist's APK lines are out of date.** Section 1 says the served APK is still 1.3.9 (code 13)
   and item R10 says the version endpoint reports it. On 12 December the endpoint reports `1.4.0+1067.7c54b4f`
   (code 101067), and the manifest on `main` (`web/public/download/koshiyam.json`) names the same build. This
   pull request adds a dated note to section 10 of the checklist; the lines themselves are left for the owner.
6. **Speed Insights** loads only on Vercel. On any other host the page asks for `/_vercel/speed-insights/script.js`
   and gets 404; nothing else depends on it.
7. **The web tests print a warning from Vite** that `vitest.config.ts` uses ES module syntax in a file loaded as
   CommonJS, which a future major version will not accept. The tests pass.
8. **Privileges.** On PostgreSQL 17 `anon` holds `MAINTAIN` on 24 of the 54 tables and `authenticated` on 25, from
   the platform's default grants. The Data API cannot use it. `service_role` can still read the TinyFish key
   through `scraper_secret`. Both are described in `docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md`.
9. **The old domain is still an allowed sign-in address.** `supabase/config.toml` and `docs/DOMAIN_MIGRATION.md`
   keep `https://viraltrending.online` and `https://admin.viraltrending.online/admin/auth/callback` as redirect
   addresses "during migration so already-issued links remain usable". The move was on 3 November and Supabase
   lets an e-mail link live for a day at most, so that reason has passed. Whoever holds that domain can receive
   sign-in redirects; remove the two entries once the old admin address is no longer used.
10. **For 39 hours in November no check ran, merges went on, and the public APK was replaced twice.** From
    13 November 12:21 UTC to 15 November 03:21 UTC all 264 workflow runs in the repository ended in
    `startup_failure` before any job started (issue #180 describes the same symptom a week earlier). In that
    time 36 pull requests were merged into `main`. Three of them matter here:
    - **#258**, the signed APK candidate built from `325e0c3`. On its first commit `apk-download` had failed, as
      it must without an acceptance record. `main` was merged into it during the outage, no check ran on the
      new commit, and it was merged 26 seconds later (13 November, 17:48 UTC).
    - **#265**, the candidate built from `7c54b4f`, which put `1.4.0+1067` on the download page. No GitHub
      Actions job ever ran on it. It was merged at 18:52:26 UTC, nine seconds after its last commit.
    - **#279** (`fc29ce2`, 14 November), which introduced CI-PUB-1 with no run to show it.

    `docs/release/acceptance.json` on `main` still says `not_ready` with every gate pending. Both APKs were
    built and signed by the publication job from commits whose CI had passed, and the one on the download page
    carries the pinned certificate. What was skipped is the acceptance of a tested candidate.

    Why the ruleset `exact-main`, last changed on 4 November, did not stop these merges: GitHub applies
    rulesets to a private repository only on a paid plan ("About rulesets" in GitHub's documentation), and the
    repository's event feed lists its change to public among the events of 6 December. The account's plan
    cannot be read from here, so this is the explanation that fits, not an established fact. The rules are
    applied today: on 12 December GitHub reported this pull request as `blocked` while one required check was
    still running and as `clean` once all nine had passed. If the repository were made private again on a free
    plan, the rules would stop applying without notice.
11. **Two extra CircleCI pipelines mark every commit green.** Besides the real `verify` workflow, each commit gets
    two workflows named `gha`: one from a second trigger in the CircleCI project `App` (the GitHub App trigger
    "Git"), one from another CircleCI project, `unseen-reels-platform`, that also builds this repository. Read on
    this pull request's head on 12 December: each has ten jobs named after the jobs in `.circleci/config.yml`,
    every job runs one command for about two seconds and succeeds, and each posts the status
    `ci/circleci: <job>`. So `ci/circleci: signed-apk-candidate` is green on every commit, pull requests
    included, although the real job runs only on `main` after an approval and built nothing. For a job that
    finishes quickly the false green can also land after the real result and hide a failure in the status list.
    The false jobs carry no project or context variables, so they hold no signing secrets, and none of these
    statuses is a required check. The triggers live in CircleCI's settings, not in the repository; issue #216
    has been open about this since 7 November.

---

## 4. The recipe-only change (15 to 23 December)

### 4.1 What was asked and how it was read

On 15 December the owner wrote:

> We are making small corrections to the site. We are moving every price in every store, and we are only
> generating menus on the basis of what users want generated. So make all the changes necessary in order to make
> the site only a generating recipe platform, not adding prices, not adding budget, not adding anything else.
> You're just making recipes on the basis of what the user wants.

Four questions about the scope were put to the owner and were not answered; the request was sent again
unchanged. The work therefore rests on the readings below. **The owner has not confirmed them.**

| Point | Reading used |
|---|---|
| "moving every price" | Removing every price. |
| "what the user wants" | The settings a household already gives: who eats, days and meals, diet, allergies, foods to leave out, favourite foods, a goal and a cooking style. No new free-text request box was added. |
| The shopping list | It stays, as a plain list of the recipes' ingredients with amounts. |
| The Android app | The website and the API change now. The API stays usable by the published app. The app itself follows as a second step, which is not started. |
| Households with allergies | The safety rule does not change without the owner's word (item 1 at the top). |
| Price collection | The scheduled jobs are switched off. The code and the collected data stay. |

### 4.2 What changed

| Part | What changed | Main files |
|---|---|---|
| Planner and API (`f060840`) | A menu is made only from the household's settings. The planner reads no offers, shops or budget. The list is the recipes' ingredients with the amounts they need. `/api/plan/generate`, `/api/menus/swap` and `/api/health` carry no price fields; `menus.budget_eur` is written as 0 because the column is required, and a swap clears the totals stored on an older menu. Pantry, budget feasibility, promotion snapshots, pack labels, the budget policy, online product search and the board's costing are removed. | `backend/src/library/planner.ts`, `backend/src/planner/generate.ts`, `backend/src/planner/data.ts`, `backend/src/planner/swap.ts`, `backend/src/domain/grocery.ts`, `backend/api/plan/generate.ts`, `backend/api/menus/swap.ts`, `backend/api/health.ts`; removed: `backend/src/domain/feasibility.ts`, `pantry.ts`, `promoSnapshot.ts`, `retailLabels.ts`, `backend/src/library/budgetPolicy.ts`, `backend/src/onlineSearch.ts`, `backend/src/planner/labelInventory.ts`, `backend/src/board/controller.ts`, `costing.ts` |
| Allergy hold (`f060840`, `fc4b0e0`) | The refusal of households with an allergy or a gluten-free diet is one switch with one message. The setup form and the help page say so before a household asks for a menu. The rule itself is as on `main`. | `backend/src/planner/allergyHold.ts`, `web/lib/allergyHold.ts`, `web/components/Onboarding.tsx`, `web/components/HelpPage.tsx` |
| A data fault found on the way (`f060840`) | Two composed meals measured lettuce in grams although the catalogue counts it by the piece. Until now these plates entered a week only when a key product was on promotion, and the week then failed the unit check. Now 0.25 of a piece. | `backend/src/library/composedMeals.ts` (`cmp-pork-neck-potatoes-salad` and `cmp-tuna-salad-bread`) |
| Scheduled jobs and monitoring (`321a2de`) | `kzp-prices.yml`, `scrapers.yml` and `brochures.yml` run only when started by hand; the Railway schedule is removed; the daily product mapping is no longer a Vercel cron. The operations swarm has six agents, no price probe and no scraper retry. The incident brief no longer counts price collection or missing shops. | `.github/workflows/kzp-prices.yml`, `scrapers.yml`, `brochures.yml`, `operations-swarm.yml`, `scrapers/railway.json`, `backend/vercel.json`, `backend/scripts/ops/` |
| Blog agents (`321a2de`) | An article that speaks of prices, promotions, brochures, budgets or saving money is never published without a person, and such a topic is never queued. Notes about merged pull requests are exempt, because a note may have to say that prices were removed. | `backend/src/blog/checks.ts`, `topics.ts`, `writer.ts`, `backend/scripts/blog/run.ts` |
| Founder dashboard (`9e4fb1b`, `fc4b0e0`) | The dashboard no longer lists the price pipeline. The catalogue of products and prices at `/admin/catalog` is replaced by a service status page. Requests for a missing shop are no longer shown. | `backend/src/adminApi.ts`, `backend/src/board/admin.ts`, `web/app/(admin)/admin/status/page.tsx`, `web/lib/serviceStatus.ts` |
| Website, signed in (`fc4b0e0`) | Setup in three steps: household; goal and diet; allergies and foods to leave out. No budget, no shops, no "lower bill" goal. Menus show days, dishes, ingredients with amounts, steps and notes. The list, the shopping mode, print, the export and the offline copy show no prices, packs or shops. Swap has two reasons. The footer of the signed-in pages reads "Планирай. Сготви. Хапни." where it read "Планирай. Спести. Хапни." | `web/components/Onboarding.tsx`, `web/lib/onboarding.ts`, `web/lib/ingredientList.ts`, `web/lib/mealPlanView.ts`, `web/components/GroceryReviewList.tsx`, `web/components/ShoppingMode.tsx`, `web/components/AppShell.tsx`, `web/app/(bg)/app/` |
| Notes of older menus (`fc4b0e0`) | Menus made before the change store notes about promotions, prices, the budget, chosen shops and foods at home, and some are no longer true. The website leaves those sentences out and shows the rest; the stored menus are not changed. | `web/lib/mealPlanView.ts` |
| Removed pages (`fc4b0e0`) | `/broshuri`, `/en/brochures`, `/app/cards`, the savings calculator, the pantry picker, the shop finder. The old addresses redirect. The site no longer asks any browser for the visitor's location. | `web/next.config.ts`; removed: `web/app/(bg)/broshuri/`, `web/app/(en)/en/brochures/`, `web/app/(bg)/app/cards/`, `web/app/(bg)/app/api/stores/route.ts`, `web/components/BrochuresPage.tsx`, `SavingsCalculator.tsx`, `PantryPicker.tsx`, `web/lib/brochures.ts`, `budgetPlanner.ts`, `savings.ts`, `loyaltyCards.ts`, `groceryPriceCoverage.ts`, `catalogModel.ts`, `catalogData.ts` |
| Public pages (`fc4b0e0`) | The landing page, getting started, the guides, help, media (videos only), the sitemap and the manifest describe menus and recipes only. | `web/components/Landing.tsx`, `SiteShell.tsx`, `GettingStarted.tsx`, `GuideExplorer.tsx`, `HelpPage.tsx`, `web/app/sitemap.ts`, `web/app/manifest.ts` |
| Blog posts (`fc4b0e0`, `851fef6`) | Five shipped posts are reworded in both languages and one new post announces the change. The site reads posts from the database, and the seed step used to insert missing posts only, so a corrected text never reached the site. It now rewrites the rows it created itself; it never touches an agent's or the founder's post, an address, a status or a date. | `web/content/blog/seed.ts`, `backend/src/blog/seedSync.ts`, `backend/scripts/blog/run.ts` |
| Legal texts (`fc4b0e0`) | See the table below. | `web/content/legal/bg/`, `web/content/legal/en/` |
| Small leftovers (`fc4b0e0`) | The brochures script no longer names a page that is gone, and nine unused style rules for price cards are removed. | `backend/src/brochures.ts`, `backend/src/brochure-sources.ts`, `web/app/globals.css` |

The changed clauses, the same in Bulgarian and English:

| Document | Clause | Change |
|---|---|---|
| Terms | 2, what the service does | Menus with recipes and a list of ingredients from the household's settings; the lines about budget, better products "when the budget allows" and savings are gone. |
| Terms | 3, allergies and food safety | "Errors in supermarket data" becomes "errors in ingredient data"; expiry warnings no longer rest on promotional data. |
| Terms | 4, now "Shopping list and third-party retailers" | The list shows ingredients and amounts. The service no longer shows prices, promotions, brochures or stores and plans to no budget. Version 1.4.0 of the app still has those screens; they no longer affect a plan. |
| Terms | 8 and 10 | "Price data" becomes "plans, recipes or other data"; no liability clause about price differences is needed any more. |
| Privacy policy | 1, two rows of the table | The settings row lists what is collected now. A new row says what remains from the removed features (chosen shops, rounded location, budget, foods at home, loyalty cards), that the website no longer collects it, why it is kept, and that it goes when the user changes it in the app, deletes the account or asks. |
| Privacy policy | 2, automated processing | The list of what the AI provider receives is fuller and has no prices or budget: ingredient lists, the menu settings, and which dishes were swapped in earlier plans. |
| Privacy policy | 3, processors | The row for Railway (price collection, no personal data) is removed. |
| EULA | 2(e), 6 and 7 | "Price data in bulk" becomes "data in bulk"; "price estimates" becomes "recipes", with a sentence on version 1.4.0; the pointer to the liability clause of the terms is corrected from 9 to 10 (it was wrong on `main` too). |

Three of these go beyond deleting words: the fuller settings row, the fuller list of what the AI provider
receives, and the removal of the Railway row. None of the documents carries a "last updated" date.

### 4.3 What the published Android app does after the merge

Version 1.4.0 is not changed by this work. It was not run against the new API; what follows is read from its code
and from the tests of the routes it calls. Its data models were read at the commit the published build was made
from (`7c54b4f`): every field it requires in a menu row, a list row and the promotions answer is still written or
returned, and it reads only `menu_id` from the answer to a new menu.

- It keeps working: sign-in by pairing, making a menu, swapping a meal, the list, offline use.
- After a meal is swapped, its list shows the new amounts. The service rewrites a changed line in place, so the
  phone updates the line it already has (section 4.8, point 1). One fault of the app itself stays until the app
  is updated: it never removes a line of the menu it shows, so an ingredient that a swap takes off the week
  stays on the phone's list. It does this today as well, with the service now in production.
- Where it showed prices it shows 0,00 €. Each list line is stored with neutral values in the old columns (one
  "pack", no product, no shop, price 0), and the app prints the line as it is.
- Its screens for shops, the budget, foods at home and loyalty cards are still there. What a user enters is saved
  to their settings and no longer used. A loyalty card saved in the app cannot be deleted in the app; it goes
  with the account or on request, as the privacy policy now says. Production holds no card today.
- Three things stay in the API only for it: `/api/products/promotions`, which answers an empty list and so
  clears the offers the phone stored; `/api/products/search-online`, which answers 410; and the swap reason
  "too expensive", which is accepted and treated as a plain swap. `/api/stores/match` is still answered.
  Each can be removed when no such version is in use.
- Its requests for a missing shop and its tickets of the kind `store_data` are stored but no longer counted as
  incidents or shown in the dashboard.

### 4.4 Data

No migration was added and nothing was deleted or rewritten in the database. The settings still hold the chosen
shops, budget and foods at home; the shop, product, price and brochure tables keep their rows; older menus keep
their stored totals and notes. The website and the API no longer read or show them. A new settings row is still
created with a placeholder budget, because the column is required.

The first production writes of this change happen at the merge, through the blog workflow (item 3 at the top):
2 posts inserted and 10 rewritten in `blog_posts`.

### 4.5 Tests

Tests of removed code went with the code. No test was skipped, disabled or weakened to pass. On 12 December the
branch had 95 backend test files with 721 tests and 68 website test files with 376 tests; on 23 December, after
the corrections of section 4.8, it has 84 with 672 and 66 with 378.

Removed with the code they tested, service (`backend/test/`):

- Whole files: `budgetPolicy` (5 tests), `promoSnapshot` (3), `onlineSearch` (6), `pantry` (3), `retailLabels`
  (7), `stores` (4), `pricingValidation` (4), `offers` (9), `offerExpiry` (4), `baselineAge` (5),
  `estimateDisclosure` (5), `boardController` (3), `loadInputsAllergens` (2), `groceryInputValidation` (5), and
  the price fixture `baselines.ts`.
- Replaced by a new file for what took their place: `onlineSearchRoute` (3) and `promotionsRoute` (4) by
  `retiredProductRoutes` (7); `chefBudgetContext` (2) by `chefContext` (5); `retailLabelRoutes` (3) by
  `allergyHold` (13).
- Blocks inside files that stay: the public-holiday cases of `season`; the budget, leftover and thin-price cases
  of `library`; three of six cases of `balance`; the "lower bill" and "discounts first" cases of
  `personalisation`; two promotion cases of `composedMeals`; "offers for a household with allergies" (4) in
  `productChecks`; "whole-pack spending and reserve" (1) in `planningQuality`; the cart total (1) in `shield`;
  one cart case in `boardBoundaries`; the scraper retry (2) in `swarm`; the missing-shop counts (2) in `ops`;
  the comparison with the deleted website copy (1) in `brochures`.
- What those files guarded and still matters was kept elsewhere: the allergy notes and the fail-closed refusal
  in `allergyHold.test.ts`, the shape of a stored row in `savePlan.test.ts`, the full week and the 48-hour rule
  in `fullWeek.test.ts`, the bounds on recipe quantities in `safety.test.ts`.
- From `main`: `backend/src/planner/data.retail-offers.test.ts` (13 cases, pull request #338) is not carried
  over, because the offer selection it tests is gone (item 10 at the top).

Removed with the code they tested, website (`web/test/`, `web/tests/`, `web/cypress/`):

- Whole files: `budgetPlanner` (6), `brochures` (4), `groceryPriceCoverage` (3), `loyaltyCards`, `catalogModel`,
  and `cypress/e2e/budget-tiering.cy.js` (2 specs, both already skipped; Cypress is in no package or workflow).
- Blocks inside files that stay: the savings estimate (3) in `web.test.ts`; prices on the shopping screen (2) in
  `shoppingSync`; directions to a shop (2) in `menuPersonalisation`; four budget and shop cases in `onboarding`;
  two pack-size cases in `mobileUxAudit` and one in `groceryReview`. Four tests in `shoppingModeRender`,
  `groceryReviewRender` and `securityHeaders` were replaced by tests of the new behaviour.

New tests: for the service, `generateRoute` (rewritten, 14), `allergyHold` (13), `retiredProductRoutes` (7),
`chefContext` (5), `savePlan` (6), `swapEngine` (9), `planInputs` (6), `healthPublic` (2), and new cases in
`swarm`, `ops`, `blogAgents`, `founderAdmin`, `safety` and `library`. For the website, `ingredientList` (9),
`serviceStatus` (4), `allergyHold` (5), the notes of older menus (2), and wording checks over the public pages,
the help page, the blog and the three legal texts in both languages.

Added with the corrections of section 4.8: 16 service tests (in `swap`, `swapEngine`, `library`,
`generationVariation`, `allergyHold` and `generateRoute`), 3 website tests (in `menuPersonalisation` and
`serviceWorker`) and an emulator test of the phone's list, `GroceryCacheTest` (4 cases). Two service tests that
compared a new list with the recipes' amounts allowed a gram and a half; they now allow only the rounding to the
gram.

### 4.6 Verification on 23 December

Run in this session on the branch head, the last time after the corrections of section 4.8. The database was not
changed since 12 December, so its results in section 3.1 stand. One Android file changed on 23 December
(section 4.8, point 10); the Android checks below were run for it.

| Check | Result |
|---|---|
| API types (`cd backend && npm run typecheck`) | exit 0 |
| API tests (`cd backend && npm test`) | 84 files, 672 tests, all passed |
| API function files | 12, the limit |
| Web tests (`cd web && npm test`) | 66 files, 378 tests, all passed |
| Web production build (`cd web && npm run build`) | exit 0; 69 routes, none of the removed pages, `/admin/status` present; exit 0 again after the corrections of section 4.8 |
| Web types, after the build | exit 0 |
| The built website, started locally | 23 addresses. Public and legal pages answer 200. `/broshuri`, `/en/brochures`, `/app/cards`, `/app/cards/abc` and `/admin/catalog` answer 307 to `/`, `/en`, `/app`, `/app` and `/admin/status`. `/app` and `/app/shopping` redirect to sign-in when signed out. No error in the server log. |
| Vercel previews of this branch | Ready for both projects: the website at `fe752c0`, the API at `9490d92` (section 3.2). Built by Vercel, not opened. |
| Public pages in a headless browser | 30 addresses at 375 px and 1440 px, 60 loads: no page error, no console error, no failed request of the site's own, no sideways scrolling. |
| Visible text of 14 rendered public pages | No price, budget, offer, brochure, loyalty or pantry wording, except the help answer that says what was removed. The blog listing still showed the old summaries, because a local build reads the live posts; the seed step corrects them at the merge. |
| Seed step against production, read-only | 2 posts to insert, 10 to rewrite, 12 unchanged. The 22 live shipped posts carry the titles and summaries that `main` ships. |
| Notes of older menus against production, read-only | Of 263 stored notes, 131 stay unchanged, 4 are shortened, 10 are reworded and 118 are left out. Every note left out is a list of prices, promotions, shops or the budget. Nothing that stays speaks of them. |
| Mutation checks of the new code | Breaking the comparison or the origin check of the seed step fails 3 tests and 1 test. Each of the 13 corrections of section 4.8, taken out in turn, fails at least one test. |
| Three swaps for each of 20 household weeks, before and after the corrections | Lines deleted and written again: 343 before, 0 after. Lines for a food neither dish uses: 18 before, 0 after (section 4.8). |
| Library menus for 1,425 households | 1,308 menus and none over the produce limit; before the correction 1,305 and 3 over it. The other 117 get no menu from the recipe library, before and after (section 4.8, last paragraph). |
| Android unit tests (`:app:testDebugUnitTest`) | 124 tests, all passed |
| Android lint and release unit tests (`:app:lintRelease :app:testReleaseUnitTest`) | Build successful |
| Android emulator test of the phone's list (`GroceryCacheTest`) | Compiled here; this session has no emulator. It ran in CI's `room-upgrade` job on `8183d36`: 7 tests on the emulator, all passed, 4 of them this test. |
| Scraper tests | 346 passed, 12 skipped (no database here) |
| CI scripts and workflow files | 71 tests OK; the workflow condition check passes; all 12 workflow files and both CircleCI files parse |
| Secret scan | 807 files, 0 secrets |
| The published app's data models (commit `7c54b4f`) against what the service stores and returns | Read, not run: no required field is missing or null (section 4.3). |
| CI on the pull request | On `8183d36` (23 December), the commit that holds all code of this pull request: all 13 GitHub Actions jobs and CircleCI's `verify` passed, as they had on `9490d92` before the corrections of section 4.8. `publish-apk` is skipped on a pull request, as it must be, and the Supabase Preview check reports "skipped". One commit earlier, on `d0d85ef`, the `backend` job had failed once: a test of this branch allowed 50 ms between its own clock reading and the one the route takes, and the CI machine took 56 ms. The code was not at fault. The test now compares with exact bounds and no allowance (`2f7fe55`); with the clock slowed on purpose the old assertion fails as it did in CI and the new one passes. The commits after `8183d36` change only this report; their results are on the pull request. |

Not verified, besides section 3.2: the Android app against this API, the two Vercel deployments, and the blog
workflow's writes, which happen only on `main`.

### 4.7 Open after this change

1. The owner's confirmation of the readings in 4.1.
2. The decision on households with allergies (section 3.7, step 16).
3. The Android app (step 20).
4. The steps 17 to 19 and 21 to 23 of section 3.7.

### 4.8 Independent review of the change (23 December)

Two reviewers that had not written the change read it, one the service and one the website, looking for what
would break for a household or for the published app. Each finding was checked against the code before anything
was changed, and each correction has a test. For points 1 to 9 the test was seen to fail without the correction.
The test of point 10 needs an emulator; it passed in CI.

| # | Severity | What was wrong | Correction |
|---|---|---|---|
| 1 | High | After a meal swap the service deleted every unticked list line whose amount had changed and wrote a new line in its place. Version 1.4.0 of the app keeps each line it has seen, so it showed the old line next to the new one: "Картофи · 4,75 кг" beside "Картофи · 4,7 кг". | A changed line is rewritten in place and stays the same line (`backend/src/domain/swap.ts`, `backend/src/planner/swap.ts`). A line is added only for an ingredient that had no unticked line. A line ticked off while the swap ran is left as bought, and what the week needs now is added beside it. |
| 2 | Medium | A swap worked out the whole list again with the household's portion factor to two decimals, as the menu row keeps it, while the list had been written with four. For a household whose factor has more decimals, and with the list ticked off, each swap added lines of a few grams for foods neither dish uses ("Паста · 10 г"). | A swap leaves alone every ingredient the week needs as much of as before. New menus are written with the two-decimal factor the row keeps (`menuPortions` in `backend/src/domain/household.ts`), so both sides use one number. For menus already stored, the comparison allows for that rounding and no more. |
| 3 | Low | A list line of one gram disappeared on any swap, and a new dish's gram of pepper was never added. The check before saving allowed the gap. | A line that is not ticked is the whole need, however small. The check allows at most half the amount. |
| 4 | Low | In a menu made before this change, a ticked line of eggs with a fraction ("9,1") got one more egg added on a swap. | Ticked eggs count as whole eggs, in the swap and in the check. |
| 5 | Low | For 3 of 1,425 households tried, the first choice of dishes needed more carrots than a household gets through, and the menu failed without another try. | The library planner tries another choice of dishes, as it does for its other limits (`backend/src/library/planner.ts`). All three get a menu. |
| 6 | Low | A gluten-free diet group that holds only children under three was not counted, so such a household was not held back like the others with a gluten-free member. No shipped app or page writes such a group. | A group counts as soon as it has a member (`backend/src/domain/safety.ts`). |
| 7 | Low, older than this change | A start date such as 30 February passed the format check and failed when the menu was saved, as an error 500. | The request is refused with 400 before anything is written (`backend/api/plan/generate.ts`). |
| 8 | Low | In the notes of older menus, a sentence about prices took the advice after it with it, for example how long cooked food keeps. A tip that named an amount of money without the word "price" stayed. | Only the sentences about prices, money, the budget, shops, promotions and foods at home are left out; every other sentence stays (`web/lib/mealPlanView.ts`). |
| 9 | Low | The note that names the seasonings an older menu left off its list was removed. For such a menu it is the only place that names them. | It is kept and reworded without the shops: "Рецептите ползват и: … Тях ги няма в списъка за пазаруване." |
| 10 | Medium, older than this change | Found while correcting point 1: the app's own list never drops a line the service has removed, so an ingredient that a swap takes off the week stays on the phone. | The phone's list is replaced by the service's list of the menu, and ticks made offline are kept on the lines that remain (`android/app/src/main/java/bg/koshiyam/app/data/local/LocalStore.kt`). This reaches phones with the next accepted release. |

One more point was raised and is not a defect of this deployment. The offline page changed while the name of the
service worker's cache did not. Browsers fetch that page again whenever the worker file changes, and it changes
here, so no visitor would have kept the old page. The cache has a new name all the same, and a test now fails
when the page changes without one (`web/test/serviceWorker.test.ts`).

How the corrections were checked, besides their tests:

- The same three swaps for each of 20 household weeks were run against the code before and after. Lines deleted
  and written again: 343 before, 0 after. Lines for a food neither dish uses: 18 before, 0 after. What version
  1.4.0 would hold against what the service holds: 1,380 lines against 992 before, 1,029 against 990 after. The
  39 lines the phone still holds too many are those of point 10.
- The 1,425 household plans of point 5 were made again: 1,308 menus and none over the produce limit.
- Each of 13 corrections in the service was taken out in turn, and each time at least one test failed. The
  website's new tests were run against the code before points 8 and 9 and the new cache name: four failed.

Not verified: version 1.4.0 itself was not run. The emulator test of point 10 could not be run in this session;
it ran in CI on `8183d36` and passed. It was not seen to fail against the app's code before the correction.

Seen on the way and not changed, because it is how the planner is built: the recipe library alone has no menu for
117 of those 1,425 households, before and after the corrections. 57 of them have a calorie target of 1,000 or
5,000 kcal a day or 24 people at the table. 34 are households of three adults of whom one is vegan (34 of the 105
tried, most of them with a keto, low-carbohydrate or vegetarian table). 26 are keto households, 2 to 4 of the 15
combinations of days and meals tried for each. With `PLANNER=auto`, the default, the planner then asks the AI
path for a menu, which needs AI credit; with `PLANNER=library` such a household is told that no menu fits its
settings.


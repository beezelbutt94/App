# KoShiYam (КоШиЯм) — platform architecture and build plan

**Written:** 12 November 2026 · **Branch:** `claude/menu-planner-app-review-csfnd8` · **Pull request:** #259 (draft)
**Audience:** the next AI agent or developer working on this repository. Read all of section 0 before touching code.

This document replaces guessing. It says what exists (checked against the code, the production database and the
hosting accounts on 12 November 2026), how every part works end to end, the rules nobody may break, and the exact
steps left, in order, each with the proof it needs before it counts as done.

> **Status on 23 December 2026: the product is recipe-only.** On 15 December the owner asked for a site that makes
> menus and recipes only, with no prices, no budget and no shops. The rules of section 0 still apply. What this
> plan says about the price pipeline, budgets, baskets, shop choice, brochures, loyalty cards and the pantry
> describes code that is removed or switched off; `docs/LAUNCH_READINESS_2026-12-12.md`, section 4, records what
> changed. Steps of this plan that depend on prices (for example the budget and stale-chain scenarios of P0.7)
> need a new decision from the owner before anyone works on them.

---

## 0. Rules for every agent (read first, follow always)

1. **Work in this repository, not a new one.** The greenfield prompt (`KoShiYam_Full_Build_Prompt_for_Claude.md`)
   is a requirements list, not an instruction to start over. Everything below builds on `web/`, `backend/`,
   `supabase/`, `scrapers/`, `android/`. Do not add a second auth system, database, API host or design system.
2. **Safety is code, never a model.** Allergies, diets, child-age rules, quantities, prices and budget totals are
   decided by deterministic TypeScript in `backend/src/domain/` and `backend/src/library/`. An AI may propose a menu;
   `validatePlanSafety`, `littleMenuProblems` and `auditSavedGroceryCoverage` decide whether it is saved.
   Never loosen a check to make a test or a menu pass. Fail closed: no plan is better than an unsafe plan.
3. **Money is integer cents.** Finance and pricing totals are rounded once, at the end. Never store a float euro
   amount in a new column. Prices carry their source (`kzp_open_data`, `scraper`, `baseline`) all the way to the UI;
   a `baseline` price is an estimate and must be labelled as one.
4. **Migrations are additive and replayable.** New file in `supabase/migrations/` with a later timestamp; `add column
   if not exists … default …`; never edit an applied migration; never drop a column in the same release that stops
   using it. Every new table: `enable row level security` + explicit `revoke … from anon, authenticated` + only the
   grants and policies it needs. Add a `supabase/tests/<name>.sql` that prints `<name>: ok` and wire it into
   `.github/workflows/ci.yml` (job `database`).
5. **Production is the owner's.** Applying migrations to the live Supabase project, changing DNS, Stripe keys, OAuth
   settings, Vercel spend limits, publishing an APK or spending money needs the owner's explicit approval in the
   conversation where it happens. An earlier approval does not carry over.
6. **Prove it, then say it.** Run the checks in section 7 before every commit. "Done" means: tests written, all
   suites green, built, and (for UI) driven in a real browser at 320/375/1440 px. Say plainly what was not verified.
7. **Bulgarian first.** User-facing text is Bulgarian; English only where an English page already exists. No medical
   claims: menus are "a general guide, not medical advice"; baby/toddler content says so on every menu.
8. **Vercel Hobby limit: at most 12 functions in `backend/api/`.** New backend endpoints are added as operations on
   `backend/api/health.ts` (`?admin=…`, `?operation=…`) plus a `vercel.json` rewrite, never as a new file, unless a file
   is removed. `backend/test/vercelFunctionCount.test.ts` enforces this.
9. **Untrusted input stays data.** Scraped pages, recipe imports, GitHub comments and forum posts never become
   instructions, SQL, HTML or prompts without validation. Render text, never markup.
10. **Small, reviewed pull requests.** One slice per commit; draft PR; CI green on the exact head before asking the
    owner to merge. Never force-push someone else's branch, never skip or delete a test to get green.

---

## 1. What the product is

A Bulgarian household tells KoShiYam who eats (adults, children and their ages), what they want from the menu
(organise my week, lose weight, gain weight, spend less), how they eat (diet, tofu yes/no, menu style), what they
cannot or will not eat (allergies, exclusions, what the children refuse), which shops they use and the budget.
KoShiYam returns:

- a **week of meals** (1–7 days on the web, up to 31 for subscribers) built from reviewed Bulgarian recipes, with
  portions sized per person and per goal;
- a **separate baby menu (6–11 months) and toddler menu (1–2 years)** when there are such children; nothing for
  babies under 6 months (milk only);
- **one shopping list** for all of it, in whole packs, from the chosen shops' current prices, promotions first,
  inside the budget, with every price's source shown;
- the ability to **swap** one meal (for another generated dish or one from the personal recipe book) without
  breaking the rest of the week, the list or the budget.

Surfaces: public site `koshiyam.app`, signed-in web app `koshiyam.app/app`, founder dashboard `admin.koshiyam.app`,
Android companion `bg.koshiyam.app` (QR-paired from the web, offline shopping list and loyalty cards).

---

## 2. Verified current state (12 Nov 2026)

### 2.1 Infrastructure

| Piece | Where | State |
|---|---|---|
| Database + Auth + Storage | Supabase project `vrmcostsvticqtyqycky` (EU, Free plan) | Healthy. 5 users (3 e-mail, 3 Google identities), 1 316 stores (717 with coordinates), 17 012 products, 1.55 M price rows, newest price 12 Nov 06:58 UTC, 68 ingredients, 35 menus (20 ready, all from the code library; 15 failed between 28 Oct and 4 Nov with `ai_unavailable`/`internal`). 0 subscriptions, 0 Stripe events, 0 AI usage rows. |
| Migrations in production | Supabase ledger | 50 applied. **Not applied:** `20261105090000_recipe_catalog_v1`, `20261105091000_recipe_catalog_publisher` (catalog tables absent, issue #182), and the two new ones from PR #259. Production also has ledger entries without a repo file (`regional_reference_prices`, `owner_staff_audit_marker`, `preferred_ingredients`, `recipe_source_candidates_staging_20261107`): reconcile before relying on a clean replay (step P0.2). **Update 12 Dec 2026:** 57 ledger records. The four records that had no file and changed the schema (`isolate_scraper_provider_credentials`, `regional_reference_prices`, `owner_staff_audit_marker`, `preferred_ingredients`) are now files with production's versions, and a clean replay matches production object by object except for three recorded differences: see `docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md`. Not applied in production on that day: the two catalog files and the four files dated 6 December. |
| API | Vercel project `koshiyam-api` (`backend/`, region fra1) | Deploys. 12 function files. Two crons: `/api/cron/normalize` daily 07:15 UTC and `?job=board` Mondays. **The daily normalize cron has failed every day since 5 Nov: the AI gateway returns 403 "Free tier users do not have access to this model".** |
| Web | Vercel project `koshiyam-web` (`web/`, Next.js 16) | Deploys; PR previews work. |
| Scrapers | Python in `scrapers/`, run by GitHub Actions (`.github/workflows/scrapers.yml`), Vercel project `scrapers` has deployments disabled | Prices are fresh (newest row today). |
| CI | GitHub Actions `ci.yml` (+ Android, pins, maintenance, operations-swarm every 4 h); CircleCI `.circleci/config.yml` | GitHub CI green on PR #259. CircleCI produced a failing second pipeline on every push (unescaped `<<`); fixed in `3557e01`. |
| TinyFish | wallet | 8.97 USD, auto-reload off. Only for approved read-only extraction (section 4.6). |
| MagicPath | design tool | **No API access from this environment.** Design tokens come from `KoShiYam_Design_System-2.md` and `web/app/globals.css`. |

### 2.2 What PR #259 adds (all tested; not deployed to production)

| Commit | Content |
|---|---|
| `fa527d3` | Planner: menu goals, styles, tofu opt-in, child dislikes, child stages, 51 baby/toddler recipes and their planner, discount-first scoring. |
| `874be63` | Migrations `20261112090000_menu_personalisation`, `20261112091000_founder_roles_finance` + `supabase/tests/founder_roles_finance.sql`. |
| `6f4efd7` | Web onboarding (4 steps), nearby stores + Google Maps directions, baby/toddler menus and planner notes on the menu page. |
| `3557e01` | CircleCI heredoc fix. |
| `d7d0bda` | `/app/account`: change e-mail, change/create password, subscribe, billing portal, cancel with refund disclosure, sign out, delete account. Web checkout returns to the web. |
| `9a70e61` | Founder-only dashboard API: people, roles, blocks, finance ledger, audit. |
| `015d6bf` | Founder dashboard pages `/admin/people`, `/admin/finance`. |
| (next) | Recipe book: paste a link → schema.org recipe read on the server (public HTTPS only, private addresses blocked at every redirect) → editable draft; portions; strict ingredient parser (a recipe is offered for swaps only when every line maps to the catalogue); "Запази в книгата" on any menu meal; delete. Menu page: "Смени" per meal with a reason and a choice of a newly picked dish or a recipe from the book; the API re-validates the book recipe and runs the same allergy, diet, budget and freshness checks. |

Test counts at `015d6bf`: backend 442, web 226, all `supabase/tests/*.sql` ok on Postgres 16 + PostGIS, `next build` ok.

### 2.3 Function checklist (question 2 of the owner's brief)

| Function | Code | Production-ready? | What is still needed |
|---|---|---|---|
| Sign up (e-mail) | `web/components/UserLoginForm.tsx`, `backend/api/auth/signup.ts` | Code complete, tested | Live run with real SMTP (P0.4). |
| Google sign in | same + `app/(bg)/app/auth/callback` | Code complete | Confirm Google provider redirect URLs for `koshiyam.app` and previews (P0.4). |
| Sign in / sign out | same; `app/(bg)/app/sign-out/route.ts` | Yes | — |
| Forgot / reset password | `UserLoginForm`, `PasswordResetForm`, callback POST with CSRF | Yes | Live e-mail test. |
| Change e-mail | `/app/account` | New in #259 | Supabase "Secure email change" setting decides whether both addresses must confirm; check it (P0.4). |
| Change password | `/app/account` | New in #259 | — |
| Subscribe | `/app/account` → `backend/api/billing/checkout.ts` | Code complete | Stripe keys, prices (`npm run stripe:setup`), `STRIPE_REQUIRE_TOS=1`, webhook secret, test-mode run (P0.5). |
| Cancel subscription | `/app/account` → `backend/api/billing/cancel.ts` + `stripe-webhook` 48 h refund | Code complete | Test-clock run of refund window (P0.5). |
| Admin dashboard | `web/app/(admin)`, `backend/src/adminApi.ts` | Founder-only in #259 | Apply migrations; enter real expenses (P0.6). |
| Design | `globals.css` tokens | Partially matches the design handoff | MagicPath comparison could not be done here (P2.3). |

---

## 3. Architecture end to end

```
 Browser (koshiyam.app)          Android app (bg.koshiyam.app)        Founder (admin.koshiyam.app)
        │  Next.js 16 (web/)              │ Kotlin/Compose, Room              │ same Next.js project,
        │  server components +            │ QR-paired device session          │ host-routed by web/proxy.ts
        │  route handlers /app/api/*      │                                   │
        ▼                                 ▼                                   ▼
 ┌───────────── Supabase (EU) ────────────────────────────────────────────────────────────┐
 │ Auth (e-mail, Google)   Postgres + RLS (every table)   Storage   Edge Functions         │
 │                          ▲            ▲                           stripe-webhook        │
 │                          │ user JWT    │ service role             tinyfish-ingest       │
 └──────────────────────────┼────────────┼────────────────────────────────────────────────┘
                            │            │
                 ┌──────────┴────────────┴──────────┐        ┌───────────────────────────┐
                 │ API: Vercel functions (backend/)  │◀──────▶│ Stripe (Checkout, Portal) │
                 │ plan/generate, menus/swap,        │        └───────────────────────────┘
                 │ billing/*, account/delete,        │        ┌───────────────────────────┐
                 │ health.ts (admin, catalog, pair)  │◀──────▶│ AI gateway / Anthropic    │
                 └───────────────────────────────────┘        │ (optional, fallback only) │
                                                              └───────────────────────────┘
 GitHub Actions: scrapers (KZP open data, Kaufland, store finders) ──▶ products, prices, stores
```

### 3.1 Who may touch what

- **Browser and Android** use the public anon key and the user's own session. Row level security decides every row:
  users read and write only their own `preferences`, `menus`, `grocery_items.checked`, `loyalty_cards`, drafts.
- **The API** verifies the user's JWT and that the session is still live (`requireUser`), then uses the service role
  for work the user may not do directly (generating, billing, deleting, admin).
- **The website never holds the service role.** It forwards the user's session to the API (`web/lib/userApi.ts`,
  `web/lib/dashboard.ts#adminApi`, `/app/api/account`).
- **Founder** = the single account `bigar1234@gmail.com` with a confirmed address **and** an `app_admins` row **and** a
  live session. Enforced three times: `web/proxy.ts` (`adminGate`), `web/lib/admin.ts#requireAdmin` (+ `am_i_admin`
  RPC), `backend/src/adminAuth.ts#requireDashboardAdmin`. The address is a constant, not an environment variable.
- **Roles** (`public.user_roles`): `tester` = Premium without paying (via `has_active_subscription`), optionally until
  a date; `moderator` = may review forum posts/replies/reports (via `am_i_moderator` in RLS). Neither opens the
  dashboard. Only the founder grants them, through the API, and each change is in `admin_audit`.
- **Blocking** = Supabase Auth ban (`ban_duration 876000h`) + delete all `auth.sessions` (`revoke_user_sessions`) +
  `user_blocks` record. The API refuses blocked users because `requireUser` checks the live session.

### 3.2 The menu pipeline (what happens when "Генерирай меню" is pressed)

1. **Web** `POST /app/api/generate` (same-origin check, session) → **API** `POST /api/plan/generate`.
2. API (`backend/api/plan/generate.ts`) checks: onboarding done, household role, entitlement (free plan used once
   unless Premium/tester/admin; free plans capped at 3 days), one generation in flight, daily quota. Inserts a
   `menus` row `status=generating`, deduplicates races, returns **202** with `menu_id`. The browser polls
   `/app/api/generation-status` every 3 s (max 100 times).
3. In the background (`waitUntil`) `runBoardPlan` → `checkFeasibility` → `generatePlan`:
   - **Inputs** (`planner/data.ts`): preferences incl. the new `menu_goal`, `menu_style`, `allow_tofu`,
     `children_months`, `child_dislikes` (read with safe defaults by `personalisation()`), the chosen stores, all
     ingredients, current offers per ingredient (store prices; stale chains fall back to 30-day **baseline**
     estimates, labelled).
   - **Allowed ingredients** (`domain/safety.ts#exclusionReason`): allergens (gluten-free diet = gluten allergy),
     diet rules, user exclusions, children's dislikes, low-sugar style (no sugar/honey), tofu unless opted in or
     plant-based, honey under 1 year, whole nuts under 5.
   - **Feasibility** (`domain/feasibility.ts`): budget vs. the cheapest realistic calories; too low → `budget_too_low`
     with the minimum and the days the budget covers. No AI is called for an impossible budget.
   - **Household size** (`domain/household.ts`): adults = 1 portion each at the goal's calorie reference (balanced /
     save money 2200, lose 1800, gain 2600, or the explicit number); children 3+ = 0.4–1.0 of a 2200 reference by
     age, never reduced by the adults' goal; children under 3 = 0 (they have their own menu).
   - **Little ones first** (`library/littlePlanner.ts`): stage per child (`childStage`), one menu per stage, meals by
     age (6–8 m: 2, 9–11 m: 3, toddler: 3 + snack), recipes no older than the youngest child, household allergies and
     ethical diets kept, adult regimes dropped, freshness per shopping trip, no dish twice a day, varied over the week.
   - **Family menu** (`library/planner.ts#planFromLibrary`): candidates per meal = every library recipe whose
     ingredients are all allowed and on sale (or a listed substitute, or a seasoning from home); portions scaled to
     the meal's share of the calorie target (×0.75–1.75). Greedy fill per slot with: real basket cost (whole packs,
     shared packs nearly free), variety (no repeat in a day or on consecutive days, protein rotation), **promotion
     bonus** (0.12 of a slot's budget per promoted ingredient, capped at 0.3), high-protein steering, deterministic
     jitter so two generations differ. Then: swap out the most expensive slots until under budget; spend headroom on
     balance (vegetables/produce goals, raised for high-vitamin; calories ±10 %; protein ≥12 %; fat ≤35 %; egg cap;
     protein families); with `save_money`, extra rounds that only lower the bill. Four attempts with decreasing
     variety before giving up.
   - **AI fallback** (`PLANNER=auto` only when the library cannot cover the household): Nutrition & Safety agent may
     only remove ingredients; Chef drafts; the same validators run; three attempts. The little-ones menu is always the
     code-built one.
   - **Shopping list** (`domain/grocery.ts`): needs per ingredient per weekly trip (family portions + add-ons for
     mixed diets + little-ones menus per child), pieces rounded up (eggs), cheapest valid offer per need (promo
     validity dates respected), sold-by-weight handling, cook-by dates, consolidation to fewer shops, optional
     quality upgrades within 10 % reserve (not for `save_money`).
   - **Final gates before saving** (`planner/generate.ts#savePlan`): structure (every day, every slot), egg limits,
     `littleMenuProblems`, `auditSavedGroceryCoverage` (packs cover every need, totals add up), finance audit in SQL
     (`board_audit_basket`). Any failure → `status=failed` with a code; the free allowance is not used.
4. Saved: `menus.plan` (`recipes`, `days`, `notes`, `little_ones`, `personalisation`), `menus.cost_breakdown`
   (every line with `packs × price = cost` and price source), `grocery_items` rows. Then the free-plan counter.
5. **Web** `/app/menus/[id]` renders the week, recipes, baby/toddler menus, notes, list, CSV and print.
6. **Swap** (`backend/api/menus/swap.ts` → `planner/swap.ts`): replace one slot for a reason (too difficult / too
   expensive / dislike), re-run the same safety and budget checks, reconcile the list, log the lesson so later menus
   avoid it. Little-ones menus are kept through a swap (`planFromStored`).

### 3.3 Prices and stores

- **Sources** (in priority order): KZP "Колко струва" daily open-data archives (per store, all major chains);
  first-party flyer pages/PDFs where the terms allow; TinyFish only for approved, read-only, bounded tasks.
  Third-party aggregators are research only.
- **Flow** (`scrapers/koshiyam_scrapers/pipeline.py`): download → hash/skip unchanged → parse → match product to
  ingredient (`matcher.py`, aliases, brand words never match produce: the "Frosch lemon" rule) → quality and glitch
  quarantine (>80 % drops) → `prices` with `observed_at`, promo price and validity → `refresh_baseline_prices`.
  An empty run never retires offers; a chain with stale data is priced from baselines and the menu says so.
- **Stores**: 1 316 rows; nearby search uses `nearest_stores(lat,lng)` (25 km cut-off in the web route) or city text.
  599 stores have no coordinates: those only appear in city search and their directions link uses the name.

### 3.4 Billing

Checkout (`backend/api/billing/checkout.ts`): one live subscription per user, 7-day trial once per account/device/card,
card always collected, ToS consent required by Stripe, start-now consent required by the app (EU 2011/83 art. 16),
idempotency key per 10-minute bucket. `client:"web"` returns to `/app/account?billing=…`, otherwise to the Android
deep link. Webhook (`supabase/functions/stripe-webhook`): idempotent `stripe_events`, upserts `subscriptions`,
refunds in full if cancelled within 48 h of the first payment. Entitlement = `has_active_subscription()` (admin,
tester or active/trialing subscription). Plans: weekly 8 €, monthly 20 €, yearly 200 € (`backend/src/billing/plans.ts`;
the web copy in `web/lib/billingPlans.ts` is test-locked to it). **Pricing is not yet confirmed by the owner.**

### 3.5 Founder dashboard

`admin.koshiyam.app` → `/admin` (KPIs, scraper health, AI cost, errors, store requests, support tickets, glitches),
`/admin/people` (search, block/unblock, tester with days, moderator), `/admin/finance` (ledger; period / year to date /
all time; income, refunds, VAT in income, income after tax, expenses, income after expenses, income tax, net result;
expenses by category and vendor; tax settings; audit). Tax figures stay hidden until rates are entered.
Also existing: `/admin/catalog`, `/admin/board`, `/admin/community` (moderation), `/admin/media`, `/admin/blog`
(articles waiting for review with the reasons, publish / withdraw both languages, research queue and food coverage).
The site header and the dashboard show an **Admin** button only when `am_i_founder()` returns true for the session.

### 3.6 Blog and its agents

`koshiyam.app/blog` and `/en/blog`, three sections: **Поддръжка и промени** (maintenance notes, plus GitHub releases
and maintenance windows), **Трикове** (light kitchen and app tricks) and **Познай храната** (food encyclopedia, 20
categories from vegetables to baby food). Article pages `/blog/<slug>`, RSS `/blog/feed.xml`, sitemap entries.

- Data: `blog_posts` (bg and en rows share `translation_key`; public reads `status='published'` only; service role
  writes; founder changes status with `founder_set_blog_status`, audited) and `blog_topics` (research queue).
  Migration `20261113090000_blog_posts.sql`, test `supabase/tests/blog_posts.sql`.
- Website: `web/lib/blog.ts` validates every row and renders plain text only. If the database cannot be reached,
  the articles shipped in `web/content/blog/seed.ts` are shown.
- Agents: `backend/scripts/blog/run.ts` via `.github/workflows/blog-agent.yml`. `maintenance` after each push to
  main and daily (one post per user-facing merged PR, last 14 days); `food` Mon/Wed/Fri and `tricks` Tue, one
  article per run; `seed` after each push (insert-if-missing). Research: TinyFish Search restricted to trusted
  sites (`backend/src/blog/sources.ts`); writing: one structured call for both languages (`writer.ts`); checks:
  `checks.ts` (no medical/detox/immunity/weight-loss claims, no links in text, right language, cited links must be
  pages read, ≥2 sites for food, no 12-word copied run; baby food, raw milk, pregnancy and allergy promises always
  go to the founder). Text is never copied; sources are linked.
- Topics: `backend/src/blog/topics.ts`, ranked by worldwide search interest; categories take turns; each article
  queues the questions readers search next. Add topics there (the seed step inserts new ones).

### 3.7 Android

Kotlin/Compose, Room v6 offline cache, WorkManager, five tabs (Today, Menu, Shopping, Recipes, More), QR pairing
from web settings (`DevicePairing`, `backend/src/devicePairing.ts`), offline loyalty wallet. It **does not yet read
or write** the new personalisation fields; it keeps working because they have defaults. Release is gated by
`docs/release/acceptance.json` (13 gates, 0 passed).

---

## 4. Build plan — steps in order

Each step: **Goal → Do → Proof (acceptance) → Owner?** Do not start a later phase while an earlier P0 is red,
except work marked *parallel*.

### Phase P0 — make what exists live and trustworthy

**P0.1 Merge PR #259.** Proof: CI green on the exact head; owner reviews and merges. *Owner merges.*

**P0.2 Reconcile the migration ledger, then apply the two new migrations.**
Do: list production migrations (`mcp__Supabase__list_migrations`), diff against `supabase/migrations/`; for every
production-only entry, recover its SQL from the database (`pg_get_functiondef`, `information_schema`) into a repo file
with the same version so a clean replay matches production. Then apply, in order, `20261112090000_menu_personalisation`
and `20261112091000_founder_roles_finance` (apply with `apply_migration`, name = file name without the timestamp).
Proof: `list_tables` shows `user_roles`, `user_blocks`, `finance_entries`, `finance_settings`, `admin_audit`;
`select menu_goal from preferences limit 1` works; `get_advisors(security)` shows no new warnings;
`supabase/tests/founder_roles_finance.sql` passes against a branch copy. *Owner approves the apply.*
Order matters: migrations first, then deploy. (The code tolerates missing columns, but the admin pages need the tables.)
*Reconcile part done on 12 December 2026 for the schema (not for the ledger's version numbers): the production-only
records were recovered from `supabase_migrations.schema_migrations` into files with the same versions,
`supabase/tests/production_parity.sql` keeps them in CI, and `docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md`
records the comparison and how to repeat it. Rewriting the ledger so that `supabase db push` works stays an owner
decision behind the backup gate in `docs/release/SUPABASE_MIGRATION_DRIFT_20261114.md`.*

**P0.3 Stop the failing paid AI cron.** *Code part done in PR #259: the cron now records one warning and returns
"skipped" when no provider is available. Still the owner's choice: add AI credit or leave AI off.* The normalize cron fails daily on a free-tier gateway. Do one of:
(a) owner adds gateway credit / an `ANTHROPIC_API_KEY` with a budget cap; or (b) set `PLANNER=library` and make
`/api/cron/normalize` skip the AI step when no provider is available (record a single warning, not an error per day).
Recommended: (b) now, (a) when revenue exists. Proof: no new `app_errors` rows for `cron/normalize` for 3 days.

**P0.4 Auth end to end on production.** Do: in Supabase Auth settings confirm Site URL `https://koshiyam.app`,
redirect URLs `https://koshiyam.app/app/auth/callback`, `https://admin.koshiyam.app/admin/auth/callback` and the
Vercel preview pattern; custom SMTP (sender on the company domain); "Secure email change" on; Google provider client
id/secret with the same redirect. Then run, with a fresh test address and a Google test account: sign up → confirm →
onboarding → first menu; sign out/in; forgot → reset; change password (other sessions signed out); change e-mail
(confirm); delete account. Proof: a dated table of each step with expected/actual and screenshots, stored in
`docs/release/`. *Owner configures providers and SMTP.*

**P0.5 Billing in Stripe test mode.** Do: owner creates/chooses the Stripe account for KoShiYam only (not shared with
other products), sets `STRIPE_SECRET_KEY` (test) on `koshiyam-api`, `STRIPE_REQUIRE_TOS=1`, runs
`npm run stripe:setup` in `backend/`, sets the webhook endpoint to the `stripe-webhook` Edge Function and stores the
signing secret in Vault. Test with Stripe test clocks: trial → charge; cancel in trial (no charge); cancel within
48 h (full refund, access ends); cancel after 48 h (access to period end); failed payment (`past_due`); portal plan
change. Proof: `stripe_events` rows, `subscriptions` states and `/app/account` texts match for each case.
Then: owner confirms prices, legal texts (#205: company details) and switches to live keys. *Owner.*

**P0.6 Fill the finance ledger.** Owner enters actual KoShiYam payments in `/admin/finance` (Vercel Pro share,
Cloudflare once paid, TinyFish top-up, MagicPath if counted, domains). Do not enter usage warnings or other projects.
Next code step (parallel, P1.6): import Stripe charges/refunds automatically as `source='stripe'` rows.

**P0.7 Ten-scenario acceptance run** (from the build prompt §9 and the UX blueprint §9). For each: build SHA, inputs,
expected, actual, PASS/FAIL, evidence. Scenarios: 1 adult; 2 adults; 2+2 aged 5/9 €300; 2+2 aged 1/5; 2+2 teens;
6 people; mixed diet; milk + egg allergy + exclusion; impossible budget; one chain stale. Add: baby 7 months + toddler
2 years; lose-weight; save-money; low-sugar; tofu opt-in on/off. Run first offline with
`backend/scripts/planner-evaluation.ts` against fixture prices, then against production prices via a test account.
*(23 December: the budget, stale-chain and save-money scenarios no longer exist; the ten households as they are
now run in `docs/audit/PLANNER_MATRIX_2026-12-23.md`.)*
Proof: `docs/release/MENU_ACCEPTANCE_<date>.md`. A FAIL becomes a failing test before it is fixed.

**P0.8 Professional review of child content.** The 51 baby/toddler recipes, their age gates (`fromMonths`) and the
notices must be reviewed by a paediatric dietitian before public launch; record the reviewer and date in
`backend/src/library/littleRecipes.ts` header. Until then keep the notice gate (already enforced). *Owner arranges.*

### Phase P1 — variety at scale and the recipe book

**P1.1 Recipe catalog in the database (issue #182).** Today menus come from 121 family recipes compiled into code;
keto has only ~10 dinner candidates and repeats within 2 weeks. Do: back up production, restore in isolation,
apply `20261105090000_recipe_catalog_v1` and `…091000_recipe_catalog_publisher` (+ #252 toolkit), verify with the
three `recipe_catalog*.sql` tests. Proof: tables exist in production; publish/withdraw works for an admin only.

**P1.2 Planner reads published catalog recipes.** Do: a loader in `backend/src/planner/data.ts` that reads published
`recipe_versions` (ingredients mapped to `ingredients.id`, base units, per-portion quantities, steps BG/EN, meal types,
protein family, prep time, cuisine) into the same `LibraryRecipe` shape; `candidates()` takes code library + catalog;
everything else unchanged. A catalog recipe without complete ingredient mapping or allergen evidence is ignored, never
guessed. Proof: unit test with a fixture catalog; `library.test.ts`-style invariants applied to catalog rows at
publish time (units, allergen words in text, portion kcal range); diversity probe shows ≥ 3 weeks without a repeated
dinner for omnivore and ≥ 2 for every diet.

**P1.3 Content: 2 000 approved Bulgarian recipes.** Sources only with documented reuse rights (own writing,
commissioned, compatible licence; MenuMag only after written permission). Pipeline: candidate → rights record →
parse → map ingredients (extend the 68-ingredient catalog first: lamb, sausages, feta varieties, more vegetables,
spices) → dedupe → nutrition from ingredients → allergen evidence → human review → publish. Targets per diet so no diet
has fewer than 150 mains. Track counts per stage. *Owner decides budget for editorial work.*

**P1.4 Recipe book completion (#173/#214/#223).** *Done in PR #259 except: editing an existing entry, two tabs with
catalog pins (needs P1.1), and "Generate a recipe".* Original scope: Two tabs (Saved from catalog / My recipes); add/edit modal;
**paste a link → draft**: a backend worker fetches only public HTTPS pages (SSRF guards: resolve and block private IPs,
re-check after redirects, size/time limits), extracts schema.org `Recipe` JSON-LD first, then text; the result is a
**private draft** the user edits; ingredients map to catalog ids or stay "unverified". A draft can be chosen as a swap
only after every ingredient is mapped; it then passes the same safety checks. "Generate a recipe" creates a draft
through the same validation, rate-limited by entitlement.

**P1.5 Swap from the recipe book.** *Done in PR #259 (web + API). Android still offers generated swaps only.* Extend `menus/swap` with `source: "generated" | "book"` and a recipe id; the book
recipe is converted to `Recipe`, scaled to household portions, validated (allergy, diet, child dislikes), priced and
reconciled like a generated swap. UI: on each meal, "Смени" → choose reason → "ново ястие" or "от моите рецепти".

**P1.6 Finance automation.** Import Stripe balance transactions daily (charges = income, refunds = refund, Stripe fees =
expense `payment_fees`) into `finance_entries` with `source='stripe'`, `external_id` = transaction id (unique, so
re-runs are safe). Optional: monthly Vercel/Supabase invoices via their APIs when the owner provides read tokens.

**P1.7 Android parity for personalisation.** Read/write `menu_goal`, `menu_style`, `allow_tofu`, `children_months`,
`child_dislikes`; show `little_ones` menus offline (Room schema migration + upgrade test); show planner notes.
Android onboarding stays QR-first per the build prompt; settings mirror the web steps.

### Phase P2 — product depth

- **P2.1 Pantry quantities and expiry** (not just "have it"), deducted once per plan, FIFO by expiry.
- **P2.2 Leftover planning**: intentional extra portions reused next day, shown as such, not as repetition.
- **P2.3 Design pass**: compare each page to the MagicPath export when it can be accessed (owner exports PNG/HTML into
  `docs/design/`); apply tokens from the design handoff (paper `#F7F4EB`, ink `#222E24`, green `#233D2C`, lime
  `#DDEB9D`, amber `#F4E0B6`, focus `#9F531F` 3 px); check 320/375/430/768/1440 px, keyboard, screen reader.
- **P2.4 Store comparison**: one shop vs. several with the price difference and missing coverage shown.
- **P2.5 Content and community**: tips, verified changelog, forum (moderators now possible), newsletter opt-in.
- **P2.6 Android release**: run the 13 gates in `docs/release/acceptance.json` on two physical devices with the exact
  signed bytes; publish only after the owner's written approval.

---

## 5. Data model essentials (only what an agent must not get wrong)

| Table | Key columns | Notes |
|---|---|---|
| `preferences` | `user_id`, `diet`, `budget_eur`, `timeframe_days`, `household_adults/children`, `children_ages int[]`, `children_months int[]`, `allergies text[]` (allergen codes), `excluded_ingredients text[]` (free text), `child_dislikes text[]` (ingredient ids), `menu_goal`, `menu_style`, `allow_tofu`, `meals_per_day`, `preferred_store_ids uuid[]` (1–3), `pantry text[]`, `diet_groups jsonb`, `updated_at` (optimistic lock: every write `eq("updated_at", old)`). | `children_months[i]` matters only when `children_ages[i] = 0`; unknown → no solid food planned. |
| `menus` | `status` (generating/ready/failed/archived), `plan jsonb`, `cost_breakdown jsonb`, `total_cost_eur`, `safety_check_passed`, `price_data_stale`, `error` (json code). | `plan.little_ones[]` holds baby/toddler menus, quantities per child. |
| `grocery_items` | one row per ingredient per trip; `packs`, `pack_size`, `unit_price_eur`, `cost_eur`, `price_source`, `checked`. | Users may update only `checked`. |
| `subscriptions`, `stripe_events` | written only by the webhook. | |
| `user_roles`, `user_blocks`, `finance_entries`, `finance_settings`, `admin_audit` | service role only (users may read their own roles). | Founder API only. |
| `ingredients` (68) | id, names BG/EN, category, base unit (kg/l/pc), perishability, shelf life, allergens, animal/meat/fish/pork flags, kcal/protein/carbs/fat per base unit. | Every recipe quantity is in the matching unit (g/ml/pc). |
| `products`, `prices`, `stores`, `chains`, `baseline_prices` | scraper-owned. | `prices.observed_at`, promo price + validity, quarantine flags. |

---

## 6. Operating budget (keep monthly spend low)

| Item | Now | Keep it low by |
|---|---|---|
| Vercel Pro (team shared with other projects; `ignoreCommand` in both `vercel.json` now skips unchanged builds) | 20 $ + usage; Agent + build CPU were 96 % of usage in Nov | Turn off Vercel Agent automatic reviews on this repo; keep `scrapers` deployments off; build only changed apps (Vercel "Ignored Build Step": `git diff --quiet HEAD^ HEAD -- web/` for web, `backend/ supabase/` for API). Set spend alerts, not auto-pause on production. |
| Supabase | Free | Enough for pilot. Watch DB size (1.55 M price rows): add a retention job keeping daily rows 90 days and weekly aggregates after (P1). Upgrade to Pro (25 $) only before public launch for backups/PITR. |
| AI | 0 (broken cron) | Library planner needs no AI. Use AI only for recipe parsing drafts and unmapped products, cached by content hash, with a monthly cap. |
| GitHub Actions | free minutes | Concurrency cancels superseded PR runs (already); Android jobs only when `android/` changes. |
| CircleCI | duplicate of GitHub CI | Decide one CI. Recommended: keep GitHub Actions, delete the CircleCI project hook (#216). *Owner.* |
| Blog agents | ≈ 1–2 $/month | One article per scheduled run (4/week) on Sonnet 5.5 with a 9 000-token cap; maintenance notes on low effort; a run stops without spending topic attempts when AI has no credit. TinyFish Search is free. |
| TinyFish / Firecrawl | 9 $ wallet / 862 credits | KZP open data covers prices; use these only for approved flyer pages, with per-run caps. No auto-reload. |

---

## 6a. Production releases are staged (website)

Since 13 Nov 2026 `koshiyam-web` (koshiyam.app and admin.koshiyam.app) uses Vercel Rolling Releases with automatic
advancement: a new production deployment serves **10 % of visitors for 30 minutes, then 50 % for 60 minutes, then
everyone**. Enabling it also turned on Skew Protection, so a visitor stays on one version for the whole session.

- Watch a rollout: Vercel dashboard → koshiyam-web → Deployments (the canary is marked) and Observability / Speed
  Insights filtered by deployment; compare errors and Core Web Vitals of the new deployment with the current one.
- Stop a bad rollout: abort it in the dashboard (or `vercel rolling-release abort`); traffic returns to the previous
  deployment. Promote early only when you are sure: `vercel rolling-release complete`.
- The team has one Rolling Release slot, used by the website. `koshiyam-api` still goes to 100 % at once, so API
  changes must stay backwards compatible with the website version that is still serving most visitors during a
  rollout, and database migrations must remain additive (rule 4).
- Stage durations were entered as minutes (30, 60). Vercel's docs are inconsistent about the unit; if the dashboard
  shows seconds, set them again there.

## 7. How to work on this repository (exact commands)

```bash
# backend (API + planner)
cd backend && npm ci && npx tsc -p tsconfig.json --noEmit && npx vitest run
# web
cd web && npm ci && npx tsc --noEmit && npx vitest run && npx next build
# database: replay every migration on a clean Postgres 16 + PostGIS, then the SQL tests (as CI does)
#   createdb koshiyam_test; psql -f supabase/tests/auth_stub.sql; for f in supabase/migrations/*.sql; do psql -f "$f"; done
#   for t in supabase/tests/*.sql (except auth_stub); psql -v ON_ERROR_STOP=1 -At -f "$t"   # each prints "<name>: ok"
python3 .github/scripts/check_recipe_catalog_migrations.py
# scrapers
cd scrapers && python -m pytest -q
# UI check: run `npx next dev`, drive the page with Playwright at 320, 375, 1440 px;
#   assert no horizontal overflow (scrollWidth <= clientWidth) and controls >= 44 px high.
```

`next dev` writes `web/AGENTS.md`; delete it before committing. Do not commit preview harness pages.

Where things live: planner rules `backend/src/domain/*`; recipe libraries `backend/src/library/*`; generation
`backend/src/planner/*`; API routes `backend/api/*` (+ `health.ts` multiplexer); web pages `web/app/(bg)/app/*`,
admin `web/app/(admin)/admin/*`; shared web logic `web/lib/*` (pure, tested in `web/test/*`).

---

## 8. Known gaps and risks (be honest about these)

1. Two new migrations and catalog migrations are not in production; production has ledger entries the repo lacks.
   *12 Dec 2026: the schema-changing ledger entries are now in the repository and a clean replay matches production
   (`docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md`). Still true: the catalog migrations and the four migrations
   of 6 December are not applied, and the ledger's version numbers differ from the file names.*
2. AI path is broken in production (gateway free tier); menus work only through the code library.
3. Variety is limited by 121 family recipes and 68 ingredients; restrictive diets (keto, milk + gluten allergy) repeat
   within one to two weeks. The fix is P1.1–P1.3, not more code rules.
4. Child content is unreviewed by a specialist (P0.8). Portions for children are general references.
5. No Stripe payment has ever run (0 events). Billing is code-complete but unproven.
6. Android ignores the new personalisation and little-ones menus until P1.7; release gates 0/13.
7. 599 stores lack coordinates, so "near me" misses them; geocode them from addresses (OSM, licensed) in P1.
8. Legal pages need the company details and a lawyer's review (#205/#155) before charging money.
9. Design: the 11 Nov 2026 handoff (the MagicPath prototype's spec) is applied to the whole website: tokens in one
   block at the top of the editorial section of `web/app/globals.css` (paper, surface, ink, muted, green, lime, soft,
   amber, line, focus), Georgia display headings with a system Cyrillic body, radii 12/20/26, 3 px focus outline,
   tabular numerals, reduced motion, side navigation in the signed-in app on wide screens, a Help page. The
   MagicPath project itself is behind its sign-in, so a pixel comparison with the prototype screens is still open:
   export them (PNG/HTML) into `docs/design/magicpath/` and compare page by page. Android keeps its own theme.
11. The blog migration is in production (applied 13 Nov 2026 in the SQL editor, ledger row `blog_posts`). The tables
    stay empty until the first push to main runs the `seed` step; until then the site shows the shipped articles.
    The agents need AI credit (`ANTHROPIC_API_KEY` or `AI_GATEWAY_API_KEY` secret) to write new articles.
10. Not verified in this session: authenticated production runs, real e-mail delivery, Google consent screen,
    physical Android devices.

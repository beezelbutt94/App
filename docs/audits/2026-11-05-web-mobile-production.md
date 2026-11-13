# KoShiYam production error audit — 2026-11-05

Baseline main: `611454724a403835917bc485ce3bde9898033e9b`. Evidence is point-in-time; no authenticated E2E or device tests were executed. Launch remains HOLD.

## Public URL and release checks (Firecrawl live maxAge=0)

- `https://koshiyam.app`: landing/download page loads. FAQ explicitly says menu planning is Android-only; user-facing web product is **not live**.
- `https://koshiyam.app/app/login`: HTTP **404**. Do not present PR #91 as a deployed fix.
- `https://api.koshiyam.app/api/health`: HTTP 200, reports `ok: true`, 10 chains `price_data_fresh: true`, planner `auto`, 118 library recipes. Health flags are not evidence of offer coverage, successful plan creation or auth.
- `https://koshiyam.app/download/koshiyam.json`: public Android package `bg.koshiyam.app`, **versionCode 13**, versionName **1.3.9**, source `60b908ebd0f63db0882b87949886ddd00e974a6b`, SHA256 `f6ec0359a56802d9e09db8d72a763ba417e976480f67f0121ac9247b540177e0`, certificate SHA256 `a225c1c84a872886c0bff5a9d95343768651ffd330fa4b22e589841b88f45119`. This is older than current main and the PR #99 candidate; no upgrade acceptance evidence.

## Runtime error groups (Vercel last 7 days)

- Web: `/admin` dashboard backend HTTP 404 (2 occurrences, Nov 2). Verify deployment routing and admin API contract; not proof of a currently reproducible fault.
- API: `/api/plan/generate` background save `grocery_items.sold_by_weight` NULL not-null violation (3 occurrences Nov 4); fix merged as PR #93 on main, but no live end-to-end regeneration has yet proven remediation.
- API: `/api/cron/normalize` Anthropic / AI Gateway 403 payment verification or insufficient credits; some plan generation calls also failed with insufficient provider credit. Do not silently purchase credits or use a paid fallback. Prefer deterministic normalization, explicit degraded status and retry policy.
- Other older API error groups exist in 7-day aggregate; classify each against current deployment SHA before filing as currently reproducible.
- GitHub combined statuses on main: CircleCI and Vercel reported success. This does not establish production readiness or APK release acceptance.

## Required critical checks

### Web client — independent product

- [ ] W-P0-01 Public `/app/login` renders and handles Google OAuth callback, PKCE, email/password and password reset. PR #91 is unmerged; verify Supabase redirect allowlist.
- [ ] W-P0-02 User A cannot fetch user B menus, grocery lists, household, subscription, receipts or profile through API, RLS or guessed IDs; revoked session rejected. PR #96 pending.
- [ ] W-P0-03 Founder/admin/support roles separated; all admin actions server-authorized and audited; `/admin` backend 404 resolved and verified.
- [ ] W-P0-04 Web planner generates 3/7-day menus for household 1–5, allergy and budget constraints; recipe swap recalculates cart; exact pack math.
- [ ] W-P0-05 Public deployment, auth route, HTTPS headers, cookie/CORS/CSRF protections, error handling, observability, rollback staging rehearsal.
- [ ] W-P0-06 Accessible responsive navigation, keyboard controls, screen reader labels, errors, loading and empty states; mobile browser and desktop.

### Android client — separate native application

- [ ] A-P0-01 Google Credential Manager works on **signed production-certificate** APK with real device and upgrade; PR #100 only adds diagnostics.
- [ ] A-P0-02 Email login, reset and session revocation, token storage, deep-link handling, role protection.
- [ ] A-P0-03 Offline cached menu/cart, queued edits, reconnect conflict resolution and idempotent sync with web.
- [ ] A-P0-04 Ten 3/7-day menu fixture combinations, allergy fail-closed, realistic weights/packs and budgets; PR #97 pending.
- [ ] A-P0-05 APK manifest matches published binary hash, certificate and source; monotonic versionCode; upgrade preserves user data; 13 acceptance gates, physical device smoke tests.
- [ ] A-P0-06 Accessibility, small-screen touch targets, network timeout/retry, crash/ANR, low-memory performance.

### Shared backend/data/security

- [ ] S-P0-01 One identity/household data contract, per-user RLS, per-resource authorization and explicit revision-based synchronization.
- [ ] S-P0-02 Stripe signature, webhook idempotency and out-of-order events; subscription entitlements server-side only; test mode only.
- [ ] S-P0-03 Scraper job success AND valid real offer coverage, provenance, expiry, chain/store scope; mark baseline estimates visibly, prevent stale promotion pricing.
- [ ] S-P0-04 Plan generation persistence, `sold_by_weight` fix, deterministic grocery totals, unit conversions, bounded quantities, allergy hard-stop.
- [ ] S-P0-05 AI provider 400/403/429/5xx fallback without unapproved paid calls; explicit degraded telemetry and non-destructive retries.
- [ ] S-P0-06 API schema/version compatibility, observability, backup/restore and staging rollback; no duplicate scheduled jobs.

## Remediation order

1. P0 auth/authorization and public web route; isolate web from admin and native Android auth flows.
2. P0 planner persistence, realistic grocery units, allergy/budget regression matrix.
3. P0 AI normalization fallback and price provenance; never claim all offers fresh based only on a health flag.
4. P0 signed Android OAuth + offline/sync E2E; publish only with owner approval and release acceptance.
5. P1 accessibility, UX, search and admin tooling; P2 new feature backlog in `docs/roadmap/WEB_ANDROID_BACKLOG.md`.

Related open PRs: #91 web auth/dashboard, #96 API revoked-session guards, #97 egg quantities, #99 APK candidate, #100 Android Google error diagnosis, #101 acceptance matrix. Review and test independently; **do not merge automatically**.

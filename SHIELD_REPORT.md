# SHIELD REPORT: security and testing pass (3 November 2026)

Scope: the Supabase database (project `vrmcostsvticqtyqycky`), the API on Vercel (`backend/`), the website and admin
dashboard (`web/`), the Android app (`android/`) and the price scrapers (`scrapers/`). The audit assumed every
endpoint is under attack, that the AI will hallucinate and that Stripe will send duplicate webhooks.

Status legend: **FIXED** = a vulnerability or bug was found and fixed (production fixes are noted);
**VERIFIED** = already correct, checked against the live system or code; **NOTE** = a residual risk or an action
for the owner.

Some names in the brief differ from this project's:
- **`match_store_by_location`:** the RPC is `nearest_stores`, plain SQL with no PostGIS.
- **`viral_recipes`:** there is no such table; recipes live in the code library and `menus.plan`.
- **`users`:** the table is `profiles`.
- **`/api/webhooks/stripe`:** this is the Supabase Edge Function `stripe-webhook`.
- **`/api/menus/generate`:** this is `POST /api/plan/generate`.

---

## Phase 1: Supabase data and RLS

| # | Finding | Status |
|---|---------|--------|
| 1.1 | `nearest_stores(999, -999)` and `nearest_stores('NaN', 'Infinity')` raised `input is out of range` inside `asin()` (HTTP 500). A spoofed GPS fix could break store selection. | **FIXED** (prod) |
| 1.2 | The `anon` and `authenticated` roles kept Supabase's default `INSERT/UPDATE/DELETE/TRUNCATE` on every public table. RLS blocked the writes, but **TRUNCATE is not subject to RLS**, and a single policy mistake would have opened a table. | **FIXED** (prod) |
| 1.3 | RLS is enabled on all 27 public tables. Users read and write only their own `profiles`, `preferences`, `menus`, `grocery_items`, `consents`, `subscriptions`, `support_tickets` and `store_requests`; household members can read the household owner's menu. | VERIFIED |
| 1.4 | `products`, `prices`, `stores`, `ingredients`, `chains`, `allergens`, `baseline_prices` and `city_centroids` are SELECT only for clients (stores: active only). Since fix 1.2 the roles hold no write privileges on these tables at all. | VERIFIED |
| 1.5 | Server-only tables (`ai_usage`, `app_admins`, `app_errors`, `scraper_runs`, `signup_attempts`, `stripe_events`, `trial_claims`) have RLS with no policy, so clients are denied everything. | VERIFIED |
| 1.6 | Quota and trial columns: `profiles.free_plans_used`, `has_used_trial` and `stripe_customer_id` are not client-writable. The only client update on `profiles` is `display_name` and `locale`; on `grocery_items` it is `checked` only. | VERIFIED |
| 1.7 | SECURITY DEFINER functions: the admin ones (`admin_*`, `billing_secret*`, `claim_trial`, `increment_free_plans_used`, `is_app_admin`, `has_active_subscription`, `trial_available`) are not executable by `anon` or `authenticated`. The client RPCs (`my_*`, `join_household`, `leave_household`, `create_household_invite`, `in_household_of`, `am_i_admin`) act only on `auth.uid()`. The advisor's WARN on these is intentional. | VERIFIED |
| 1.8 | Admin access (RBAC): `web/proxy.ts` and `adminGate` send everyone except a confirmed-email allowlisted admin to `/admin/login`. Every admin page and server action calls `requireAdmin()` again. The `/admin` routes return 404 on the public host. The admin data RPCs are service-role only. | VERIFIED |
| 1.9 | Leaked-password protection (HaveIBeenPwned) is off in Supabase Auth. | **NOTE**, owner: Dashboard → Authentication → Passwords |

**Fix (1.1, 1.2):**
- **Migration:** `supabase/migrations/20261103000300_shield_hardening.sql`.
  - `haversine_km` clamps `asin()` to ≤ 1.
  - `nearest_stores` returns no rows for null, NaN or out-of-range coordinates, and clamps `p_limit` to 1–100.
  - Client roles lose TRUNCATE, REFERENCES and TRIGGER everywhere, and lose every write except the ones the app performs (each still gated by RLS):
    - `preferences`: own row;
    - `consents`: insert only;
    - `grocery_items.checked`;
    - `profiles(display_name, locale)`;
    - the `store_requests` and `support_tickets` insert columns.
  - Default privileges for future tables are revoked the same way.
- **Production check:**
  - `nearest_stores(999, -999)`, `('NaN', 'Infinity')` and `(null, null)` return 0 rows, and a Sofia lookup still returns 5.
  - `anon` can no longer TRUNCATE `prices`; `authenticated` can no longer INSERT into `products` or UPDATE `subscriptions` or `free_plans_used`.
  - The app's own writes still work.
- **Regression test:** `supabase/tests/shield.sql`, run in CI against a database built from all migrations.

## Phase 2: API gateway and endpoints

| # | Finding | Status |
|---|---------|--------|
| 2.1 | **Stripe webhook** (`supabase/functions/stripe-webhook`): it rejects a request without a `stripe-signature` header (400), then verifies it with `constructEventAsync` against the webhook secret before any processing. The 48-hour refund and the subscription upgrade run only after that check. | VERIFIED |
| 2.2 | **Duplicate webhooks:** every event id is recorded in `stripe_events` (insert on conflict do nothing). An event already processed returns without effect; a failed one is retried. | VERIFIED |
| 2.3 | **TinyFish key:** it is only read server-side (`backend/src/onlineSearch.ts`, `TINYFISH_API_KEY`, a Vercel *sensitive* env var). The Android app calls `/api/products/search-online` on our API and never sees the key. The same holds for the Anthropic, Stripe and Supabase service keys. | VERIFIED |
| 2.4 | **Generation race:** two `POST /api/plan/generate` calls fired at the same instant both passed the "already generating" check, so a free user could get several free plans and several AI runs. | **FIXED** |
| 2.5 | **Generation limits:** the paywall allows one free plan, then a subscription is required. Only one generation can be in flight, there are at most 10 per rolling 24 hours (429), and the request body is checked by a zod schema. Swaps have their own daily limit. | VERIFIED |
| 2.6 | **API response headers:** HSTS (with preload), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and `Content-Security-Policy: default-src 'none'` on every route; the billing return page has its own narrow policy. The website has HSTS, a CSP and COOP. | VERIFIED |

**Fix (2.4):** `backend/api/plan/generate.ts`. After the menu row is inserted, the handler re-reads the user's
generating menus. Only the oldest proceeds; the others are deleted and answered with 409 `already_generating`.

## Phase 3: Android client

| # | Finding | Status |
|---|---------|--------|
| 3.1 | **HTTPS only:** `network_security_config.xml` sets `cleartextTrafficPermitted="false"` for every connection. | VERIFIED |
| 3.2 | **Certificate pinning:** `api.koshiyam.app`, the legacy `api.viraltrending.online` and `*.supabase.co` are pinned to 7 root CA keys, expiring 2027-10-28. The daily `pins.yml` workflow checks the live certificates against the pins. | VERIFIED |
| 3.3 | **Session storage:** the Supabase session (access and refresh tokens) is encrypted with AES-GCM using a key held in the Android Keystore (`KeystoreSessionManager`). This gives what EncryptedSharedPreferences gives (a library now deprecated), without the dependency. | VERIFIED |
| 3.4 | **Other storage:** plain SharedPreferences holds only consent flags. The Room database caches the menu and shopping list; it holds no tokens or credentials and lives in app-private storage. | VERIFIED |
| 3.5 | **Backups:** `allowBackup="false"`, and the data-extraction rules exclude cloud backup and device-to-device transfer, so tokens and cache never leave the device. | VERIFIED |
| 3.6 | **Obfuscation:** release builds use `isMinifyEnabled = true`, `isShrinkResources = true`, `proguard-android-optimize.txt` and `proguard-rules.pro`. CI's `release-quality` job builds the minified release APK on every PR. | VERIFIED |

## Phase 4: real-world tests (run)

| # | Test | Result |
|---|------|--------|
| 4.1 | **Financist** (`backend/test/shield.test.ts`): a 10-item cart with float-hostile prices (0.1 + 0.2, x.xx5, promotions, several packs). The total equals the sum of the rounded line costs in integer cents, and a total claimed in the AI's notes is ignored. Prices and totals only ever come from database offers and code. | PASS |
| 4.2 | **Dietologist** (`backend/test/shield.test.ts`): a peanut ingredient for a profile with a peanut allergy is a hard rejection (`allergen`). Peanuts mentioned only in the steps ("печени фъстъци") are also rejected (`allergen_text`). Without the allergy the same recipe passes. | PASS |
| 4.3 | **Missing prices in a feed:** `build_batch` passed a `None` price straight to the database insert, where `prices.price_eur` is NOT NULL. One bad row could fail a whole chain's import. | **FIXED** |

**Fix (4.3):** `scrapers/koshiyam_scrapers/pipeline.py`.
- **Sanitising:** `sanitize_offer` drops offers whose shelf price is missing, text, NaN, zero, negative or over 1000 €. It also clears a promo or card price that is not a discount.
- **Logging:** dropped rows are counted in `Batch.dropped_invalid_price` and logged.
- **Tests:** `scrapers/tests/test_shield.py`.
- **Planner side:** the planner already discards any offer row with a missing or invalid price or pack size (`assembleOffers`), so menu generation cannot crash on bad data.

**Test runs (all green locally):**
- **Backend:** `tsc` passes; 201/201 vitest tests pass.
- **Web:** `tsc` passes; 25/25 tests pass.
- **Scrapers:** 103 pytest tests pass against the local Postgres (3 skipped); `ruff` is clean.
- **Android:** `testDebugUnitTest` passes.
- **SQL tests:** all migrations apply on a clean database, and `household_sharing.sql` and `shield.sql` both pass.

## Owner actions still open

1. **Leaked-password protection:** Supabase → Authentication → Passwords → enable.
2. **GitHub code scanning:** repo Settings → Code security → CodeQL "Default", plus Secret scanning and Push protection.
3. **APK signing secrets:** add the `android-release` signing secrets (keystore handed over privately) so CI can publish signed APKs.
4. **Key rotation:** rotate any key that was ever pasted into a chat.

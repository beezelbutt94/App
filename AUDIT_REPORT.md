# КоШиЯм production audit

Started 28 Oct 2026. Covers the Android app (`android/`), the API (`backend/`), the Stripe webhook Edge Function
(`supabase/functions/`), the database (`supabase/migrations/`), the web app and admin dashboard (`web/`) and the
price scrapers (`scrapers/`).

Status: `[fixed]` changed in this audit · `[ok]` verified, no change needed · `[note]` accepted, with the reason.

## Phase 1: hollow functions, placeholders, unhandled errors

### How the code was scanned
- **Markers and empty bodies:** searched every `.kt`, `.ts`, `.tsx`, `.py` and `.sql` file (163 files) for `TODO`, `TODO()`, `FIXME`, `pass`, "implementation pending", mock, fake and dummy data, and empty `catch` blocks.
- **Error handling:** read every network and database call site in the Android data layer, the view-models, the API routes and the dashboard loader.

### What the scan found

**`[ok]` No `TODO()`, `FIXME`, mock data or placeholder implementations anywhere.**
- The only `pass` lines are exception class bodies (`FetchError`, `SourceNotPermitted`, `LayoutChanged`).
- The fixed lists in the app are domain vocabularies, not stand-ins for data:
  - diets, allergens (the EU 14), chains and report categories;
  - menus, the shopping list and stores always come from Supabase through Room.

**`[fixed]` Crash: "fix my budget" offline.**
- `MenuViewModel.applyBudgetFix` loaded and saved preferences with no error handling.
- Without a connection, the exception escaped `viewModelScope` and closed the app.
- It now shows the error in the menu screen.

**`[fixed]` Generate: a response without `menu_id` became the string `"null"`.**
- That id was then polled forever.
- `MenuRepository.generate` now raises `ApiException("bad_response")`.

**`[fixed]` HTTP client: a non-JSON body crashed the parser.**
- A captive-portal page or proxy can answer 200 with HTML, and `BackendApi` cast it straight to `JsonObject`.
- It now raises `ApiException("bad_response")`.
- The public version check also parses structured error bodies now.

**`[fixed]` API: a menu could stay "generating" forever.**
- When generation failed, the update that marks the menu `failed` ignored its database error.
- The error is now reported to `app_errors`.

**`[fixed]` API: the free-plan counter could fail silently.**
- `increment_free_plans_used` ignored its error, so a free user could get another free plan without anyone knowing.
- It is now reported. It also runs only after the plan is saved, and is never undone by a later failure.

**`[fixed]` Nightly normaliser counted failed product updates as done.**
- Failed updates are now reported and skipped, so the next run retries them.

**`[fixed]` Error reports lost Supabase error messages.**
- Supabase errors are plain objects, and `reportError` logged them as `[object Object]`.
- The new `toError()` keeps the message; it has a unit test.

**`[ok]` Android view-models.**
- Every other `viewModelScope.launch` / `LaunchedEffect` that touches the network has `runCatching` or `try` and shows an error state.
- Checked in: auth, onboarding, store picker, menu, swap, grocery, premium, household and settings.

**`[ok]` Web dashboard.**
- `loadDashboard` checks every query's `error` and fails loudly.
- Admin actions check `error`.

**`[ok]` Scrapers.**
- Network failures are logged and retried with backoff.
- A layout change raises `LayoutChanged`, so the run is recorded as failed instead of writing empty prices.

## Phase 2: core mandates

### Security

**`[ok]` R8.**
- `isMinifyEnabled` and `isShrinkResources` are on for release builds.
- The keep rules in `proguard-rules.pro` cover kotlinx.serialization, Ktor/OkHttp and Credential Manager.

**`[fixed]` Certificate pinning.**
- Before this audit, only `api.viraltrending.online` was pinned.
- Supabase was not, and it carries sign-in tokens and all user data. `vrmcostsvticqtyqycky.supabase.co` is now pinned to the same CA root keys.
- Its certificates come from Google Trust Services WE1 and WR1 (checked on crt.sh), which chain to GTS Root R4 and R1. Both roots are pinned.
- `.github/scripts/check-pins.sh` checks every pinned host's live chain daily and on every change to the pins.
- The pins expire on 2027-10-28; after that Android stops enforcing them rather than locking old installs out.

**`[ok]` Encrypted session storage.**
- The Supabase session (access and refresh tokens) is AES-256-GCM encrypted under an Android Keystore key (`KeystoreSessionManager`).
- This replaces `EncryptedSharedPreferences`, which Google deprecated with `security-crypto`; the protection is the same.
- `allowBackup=false`, and the backup and device-transfer rules exclude all app data.
- The only plain preference is the crash-report consent flag. The Room cache holds menus and the shopping list (no secrets), stays in the app sandbox and is excluded from backups.

### Database bridge (store locations)

**`[ok]` Store locations are mapped to store ids on the server, not on the phone.**
- The mandate names `LocationStoreMapperUseCase` and `match_store_by_location`. Neither exists, and adding them would duplicate this mapping.
- **Scraper side:**
  - The scraper (`scrapers/koshiyam_scrapers/run.py: locate_stores`) matches each store to a Google Places result (Places API) or an OpenStreetMap shop.
  - It writes the coordinates and the `google_place_id` onto the store's own row (`set_store_location`).
- **App side:**
  - The app sends the phone's GPS position to `nearest_stores(lat, lng)`, which returns our store ids by distance.
  - Stores without a pin are listed by city through `stores_in_city`.

### Budget math

**`[ok]` Every euro figure is computed in code. The AI picks recipes and never prices them.**
- `backend/src/domain/grocery.ts` computes the shopping list:
  - packs = ⌈quantity ÷ pack size⌉;
  - line cost = packs × unit price (the promo price when one is active);
  - menu total = sum of the lines.
- `planner/generate.ts` rejects a menu whose computed total exceeds the budget (`over_budget`) and asks the AI for cheaper recipes.
- `total_cost_eur`, `savings_eur` and every grocery line are written from those numbers.
- Unit tests: `grocery.test.ts`, `pantry.test.ts`, `swap.test.ts`.

### Expiry reminders

**`[ok]` The cook-today reminder is wired end to end.**
- The mandate names `GroceryExpiryWorker`; the worker that does this is `CookReminderWorker` (`android/.../work/Workers.kt`).
- It runs every morning at 09:00 from the Room cache, with no network needed.
- It finds the perishable items whose cook-by date is today (`GroceryDao.dueOn`) and posts a local notification on the "cooking reminders" channel.
- On Android 13 and later it asks for `POST_NOTIFICATIONS` at startup.

### Stripe 48-hour refund

**`[ok]` Implemented and tested.** In `supabase/functions/stripe-webhook/logic.ts: applyRefundWindow`, a cancellation from the app, the Stripe customer portal or account deletion:
- **Within 48 h** of the first real charge (`REFUND_WINDOW_MS`): refunds that payment in full and ends Premium immediately.
- **Not counted:** the €0 trial invoice does not start the window.
- **Safeguards:** an idempotency key prevents a second refund.
- **Tests:** 11 tests in `backend/test/stripe-webhook.test.ts` cover inside and outside the window, replays and trials.

## Phase 3: launch readiness

### Offline shopping-list sync

**`[fixed]` A tick made offline now reaches Supabase as soon as the connection returns.** Before this audit:
- the push only happened on the next 12-hour background sync, and only when the battery was not low;
- a tick made while a push was running could be marked "synced" without ever being sent.

Now:
- A failed push queues a `CheckSyncWorker`. It runs as soon as there is a connection and retries with exponential backoff.
- `markSynced` clears the flag only if the row still holds the pushed value.
- Downloading a fresh list keeps unsynced local ticks (`replaceForMenu`).
- A tick from another household phone never overwrites an unsynced local tick (`applyRemoteCheck`).

### Admin dashboard

**`[fixed]` The proxy now turns away non-administrators before any admin page renders.**
- Before, the Next.js proxy (`web/proxy.ts`, the Next 16 name for middleware) only refreshed the Supabase session cookie.
- Protection relied on `requireAdmin()` in every page and server action, which already blocked access on the server, not just in the browser.
- The proxy now redirects to `/admin/login` unless the visitor is signed in, has a confirmed e-mail and is on `ADMIN_EMAILS`. `requireAdmin()` still runs on every page and action.
- The decision is a pure function (`web/lib/adminAccess.ts: adminGate`) with unit tests.
- `/admin` also answers 404 on the public domain; it is served only on `admin.viraltrending.online`.

### Keys and secrets

**`[ok]` No secret is in the source code.**
- Stripe keys, the webhook secret, the Supabase secret key, the Anthropic key and the cron secret live in:
  - Vercel environment variables;
  - Supabase Vault and function secrets;
  - GitHub Actions secrets.
- `.env*`, `secrets.properties`, `local.properties`, keystores and `google-services.json` are git-ignored.
- Android build values come from `android/secrets.properties` or environment variables.

**`[note]` The Supabase anon key is the one key in source, and that is by design.**
- It is a public client key (JWT role `anon`). Every installed app and every web page carries it anyway.
- Row-level security on every table decides what it can read.
- `android/app/build.gradle.kts` and `web/lib/config.ts` use it only as a default; an env var overrides it.

**`[fixed]` New CI job `secrets` blocks committed keys.**
- It runs `.github/scripts/check-secrets.py` on every pull request.
- It fails if any tracked file contains:
  - a Stripe, Anthropic, Supabase secret, Google or GitHub key, or a private key;
  - a Supabase JWT whose role is not `anon`.

## Verification
- **Backend:** `tsc`; 84 out of 84 tests (one new).
- **Web:** `tsc`; 13 out of 13 tests (two new); `next build`.
- **Android:** `compileReleaseKotlin`, unit tests.
- **Secret scan:** `check-secrets.py` finds 0 secrets in 236 tracked files. It catches a test Stripe key and a `service_role` JWT.
- **CI:** `ci.yml` and `pins.yml` (the live pin check) run on the pull request.

# Security architecture: what a breach of each part can and cannot reach

Goal: a compromise of one platform or credential stays inside that compartment.

Status, 3 November 2026:
- **Done** means applied and verified.
- **Owner** means it needs an account holder: a dashboard setting, a key rotation or 2FA.

## Authenticated API session checks — 4 November 2026

The backend verifies each user JWT, then checks its user/session pair through the existing service-only
`board_dashboard_session_live` RPC before running an authenticated app operation. Signed-out, deleted,
expired or missing sessions receive 401; session-check outages receive a generic 503 and cannot authorize
work. No positive result is cached across requests. The lookup exposes no session data and remains denied
to public and authenticated Data API clients. This extends the existing dashboard revocation protection
to app endpoints, including billing, account deletion, menu generation and provider-backed searches.

This is backend API protection. Direct Supabase Data API requests retain their existing RLS and JWT
expiration behavior; session revocation does not instantly invalidate an already issued access JWT there.
The change requires deployment. It does not rotate signing keys or claim universal breach isolation.

## 1. Compartments and what each one holds

| Compartment | Holds | Can reach | Cannot reach |
|---|---|---|---|
| **Android app** (every phone, and the APK itself) | Supabase publishable key (public by design), the user's own session (AES-GCM with a key held in the Android Keystore) | That user's own rows, through RLS. The API as that user. | Other users' data, any server secret. The APK contains no secrets. Pinned TLS blocks interception. |
| **Website and admin dashboard** (Vercel `koshiyam-web`) | `ADMIN_EMAILS`, `ADMIN_API_BASE_URL`, the public Supabase URL and key | Admin data only through the API, with the admin's own login; the API re-checks the `app_admins` grant. | No database key, no Stripe or AI key. A breach of this project leaks nothing privileged. |
| **API** (Vercel `koshiyam-api`, production only) | `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `TINYFISH_API_KEY`, `CRON_SECRET` | The whole database (service role), Stripe actions allowed by its key, AI and TinyFish spend. | The Stripe webhook secret and the scraper password (both in Supabase Vault). GitHub, the APK signing key. |
| **Preview builds** (any pushed branch) | **Nothing secret** since 3 Nov: every secret is production-only. | Nothing. They cannot even start the API, because the database key is absent. Vercel Authentication guards every non-custom URL. | Production keys, user data. |
| **Supabase Edge Function `stripe-webhook`** | Stripe key and webhook secret (Vault), the built-in service role | Subscriptions, refunds. | Runs only for requests with a valid Stripe signature; duplicate events are ignored. |
| **Nightly price job** (GitHub Actions) | `DATABASE_URL`, optional TinyFish and Google keys | **After the owner switch (step 1 below):** stores, products, prices, run logs and town centres only (role `koshiyam_scraper`). The TinyFish key comes from the job's own environment. | Profiles, preferences, menus, grocery lists, subscriptions, Stripe events, tickets, admin tables, every Vault secret (since 4 November the role may no longer call `scraper_secret()`). It cannot delete stores, bypass RLS or create roles. |
| **Maintenance agent** (GitHub Actions) | Service role (only in the incident-collection step), Anthropic key, optional GitHub token | Reads incidents. The AI step gets **no** database key and can only open PRs; it never merges or deploys. | Production deploys, signing keys. |
| **Operations swarm** (GitHub Actions, every 4 h) | Service role (only in the probe step, after `npm ci --ignore-scripts`), the workflow's own `GITHUB_TOKEN` | Reads health signals, opens one issue, may re-dispatch the price workflow. | Deploys, signing keys, Stripe. |
| **APK publishing** (GitHub environment `android-release`) | Keystore and its passwords, `APK_PUBLISH_TOKEN` | Runs only on `main` pushes; PR code never gets these secrets. | The database, Stripe, Vercel. |

## 2. Done (applied and verified)

**Database (Supabase)**
- RLS is on for all 27 tables.
- `anon` and `authenticated` lost TRUNCATE and every write the app does not perform. Quota and trial columns are server-only. (`20261103000300_shield_hardening.sql`)
- **Price job role** `koshiyam_scraper` (`20261103000400_scraper_role.sql`):
  - no superuser, no RLS bypass;
  - writes go through explicit RLS policies on the 5 ingestion tables only;
  - until 4 November the TinyFish key came through `scraper_secret()`, which refuses any other secret name. Since `20261104152337_isolate_scraper_provider_credentials.sql` the role may not call it: the key comes from the job's own environment (`TINYFISH_API_KEY`), and CI (`supabase/tests/production_parity.sql`) fails if the role gets that right back. The function and the Vault copy of the key remain for server use (`service_role` can still call it);
  - its random password was generated inside the database and stored in Vault as `koshiyam_scraper_db_password`, so it was never in chat or git.
- **Tests:** every price-job database call was exercised as this role. CI (`supabase/tests/shield.sql`) now fails if the role ever gains access to people or money tables.

**Vercel**
- `ANTHROPIC_API_KEY`, `TINYFISH_API_KEY` and `CRON_SECRET` were moved from production + preview to **production only**; the other secrets already were.
- Vercel Authentication protects all deployment URLs except the custom domains, on both projects.
- Security headers on both projects: HSTS with preload, CSP, no framing.

**GitHub Actions supply chain**
- Every third-party action is pinned to a commit SHA, and Dependabot keeps the pins current. Before, a hijacked `@v4` tag could have run inside the job that holds `DATABASE_URL`.
- `npm ci --ignore-scripts` runs before the steps that hold the service-role or Anthropic key, so a malicious package cannot plant code for that step.
- The price job checks out without a persisted GitHub token.

**Application** (see `SHIELD_REPORT.md`)
- Signature-verified, idempotent Stripe webhook.
- Rate limits on menu generation (one in flight, no parallel race, 10 a day), swaps, sign-ups, support tickets and store requests.
- Certificate pinning in the app.

## 3. Owner actions, most important first

1. **Move the price job to its own role.**
   1. In the Supabase SQL editor run `select decrypted_secret from vault.decrypted_secrets where name = 'koshiyam_scraper_db_password';`.
   2. In GitHub → Settings → Secrets → Actions, set `DATABASE_URL` to
      `postgresql://koshiyam_scraper.vrmcostsvticqtyqycky:<that password>@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`.
      Do the same on Railway, if it runs the job.
   3. Run **Nightly prices** manually (Actions → Nightly prices → Run workflow) and check that it is green.
   4. Then reset the `postgres` database password (Supabase → Database → Settings), so the old full-access URL stops working.
2. **Rotate every key that was ever pasted into a chat.**
   - Supabase: create a new secret key (`sb_secret_…`) and put it in Vercel as `SUPABASE_SECRET_KEY`, then disable the legacy JWT keys.
   - Stripe, Anthropic and TinyFish keys.
   - The keystore passwords, if they were ever shared.
3. **Stripe restricted key.** Replace `STRIPE_SECRET_KEY` on Vercel with a restricted key (`rk_live_…`) limited to Checkout Sessions, Customers, Subscriptions and the Billing Portal. Refunds run in the Supabase function with its own key. A leaked API key then cannot pay out or read other data.
4. **2FA everywhere:** GitHub, Vercel (it is also the domain registrar), Supabase, Stripe, Anthropic, Google Cloud and the email account behind them. Keep the Vercel team to one member.
5. **GitHub repository settings:**
   - protect `main` (pull request and green CI required);
   - restrict the `android-release` environment to `main` with a required reviewer;
   - enable Secret scanning, Push protection and Code scanning (CodeQL "Default").
6. **Vercel Firewall** (the API would not create it remotely). Open koshiyam-api → Firewall, enable it and add two rules:
   - `/api/auth/` and `/api/billing/` (except `/api/billing/return`): rate limit of **10 requests per 10 minutes per IP**, then deny for 15 minutes;
   - `/api/` (except `/api/cron/normalize`): **120 requests per minute per IP**, then deny for 5 minutes.

   Turn on Attack Challenge Mode during an attack. Set a spend limit under Spend Management.
7. **Supabase:**
   - enable leaked-password protection (Authentication → Passwords);
   - require MFA for dashboard members;
   - keep SSL enforcement on.
8. **Anthropic:** separate keys for the API and the maintenance agent, each with a monthly spend limit, so one leak can neither stop nor drain the other.

## 4. If a part is breached: what to rotate

| Breached | Do immediately | Not affected |
|---|---|---|
| A phone or the APK | Nothing server-side (no secrets in it). Revoke that user's sessions in Supabase Auth if needed. | Everything else |
| `koshiyam-web` | Redeploy from a clean commit. Check `ADMIN_EMAILS`. | Database, Stripe, AI (no keys there) |
| `koshiyam-api` / the Vercel account | Rotate the Supabase secret key, the Stripe key, Anthropic, TinyFish and `CRON_SECRET`; redeploy. | The Stripe webhook secret and scraper password (Vault), GitHub, the APK signing key |
| GitHub repo or Actions | Rotate `DATABASE_URL` (Vault: `alter role koshiyam_scraper password …`), the maintenance service-role key, `APK_PUBLISH_TOKEN` and the keystore if `android-release` ran; review recent workflow changes. | With the scraper role: users, payments, the API keys on Vercel |
| Supabase account | Rotate all Supabase keys and Vault secrets (Stripe, scraper, TinyFish). | Vercel deploy access, GitHub |
| Stripe key | Roll it in Stripe; update Vercel and Vault. | The database, AI |

## 5. Remaining risk

The API's service-role key is the largest single credential: it bypasses RLS. Narrowing it means moving the API to
per-request user tokens, or to dedicated Postgres roles per route. That is a larger refactor; until then, keep it
production-only, rotate it after any doubt, and protect the Vercel account with 2FA.

The maintenance agent's collection step and the operations swarm's probe also use the service role. A read-only
monitoring role would remove that.

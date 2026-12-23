# КоШиЯм — setup and launch guide

Use [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) for the controlling release status and acceptance gates.
This guide describes configuration; connecting a domain does not mean the APK is accepted for launch.

| Address | What runs there | Where it is hosted |
|---|---|---|
| `koshiyam.app` | Landing page + legal documents (`/terms`, `/privacy`, `/eula`, `/refund`, `/disclaimer`, English under `/en/…`) | Vercel project **koshiyam-web** (`web/`) |
| `admin.koshiyam.app` | Admin dashboard (MRR, AI cost per user, errors, tickets, service status) | same project **koshiyam-web** |
| `api.koshiyam.app` | App API (plans, billing, account deletion, crons) | Vercel project **koshiyam-api** (`backend/`) |
| `…supabase.co/functions/v1/stripe-webhook` | Stripe webhooks + automatic 48-hour refunds | Supabase Edge Function (already deployed) |
| Railway | Nothing: the price scrapers are switched off (section 6) | — |

## 0. Domain ownership and compatibility

`koshiyam.app` is registered in Vercel and connected directly to the existing KoShiYam projects.
`www.koshiyam.app` redirects to the apex. Keep `api.viraltrending.online` connected for APKs that
already have that API hostname compiled in. Existing APKs need a signed update to use the new URLs.
Do not delete or reassign unrelated projects, StudioForge, the old domain's DNS/email records or
its AdSense `ads.txt`. The historical GoDaddy handoff does not describe this new primary domain.
See [DOMAIN_MIGRATION.md](DOMAIN_MIGRATION.md) for the cutover and outstanding provider settings.

## 1. Google Cloud (Sign in with Google)

1. https://console.cloud.google.com → create project **koshiyam**.
2. *APIs & Services → OAuth consent screen*: External, app name "КоШиЯм", support e-mail,
   home page `https://koshiyam.app`, privacy policy `https://koshiyam.app/privacy`,
   terms `https://koshiyam.app/terms`, authorised domain `koshiyam.app`,
   scopes `email`, `profile`, `openid`.
3. *Credentials → Create OAuth client ID*:
   - **Web application** (used by Supabase and the app): redirect URI
     `https://vrmcostsvticqtyqycky.supabase.co/auth/v1/callback`. Copy the **client ID** and **secret**.
   - **Android**: package `bg.koshiyam.app` + the SHA-1 of your signing key
     (`keytool -list -v -keystore upload.jks`; add the Play App Signing SHA-1 later too).

## 2. Supabase (project `koshiyam`, already created)

1. *Authentication → Sign In / Providers → Google*: enable, paste the **Web** client ID and secret.
   Under *Authorized Client IDs* add the Web client ID (the app signs in with an ID token).
2. *Authentication → URL Configuration*: Site URL `https://koshiyam.app`; add redirect URLs
   `koshiyam://auth` (app) and `https://admin.koshiyam.app/admin/auth/callback` (dashboard).
3. *Authentication → Email*: keep "Confirm email" on. Configure custom SMTP (Resend, Brevo…)
   before accepting public registrations; the built-in sender has strict quotas and recipient restrictions.
   Verify the sending domain with the provider's exact DNS records (including DKIM and SPF) before switching.
   Signup uses the public Auth endpoint and sends its confirmation link back to `koshiyam://auth`;
   that redirect must be in the allowlist above. Never bypass email confirmation to work around mail limits.
   After changing mail or URL settings, test delivery to an external address, verify the link destination,
   and confirm that sign-in is denied until the email link is used. The default Site URL must not be localhost.
4. *Project Settings → API Keys*: copy the **service_role** key (servers only — never in the app).
5. *Connect → Session pooler*: note the pooler host (`aws-1-eu-central-1.pooler.supabase.com` for this project).
   The scrapers connect as their own least-privilege role `koshiyam_scraper.<project-ref>`, never as `postgres`;
   read its password in the SQL editor with
   `select decrypted_secret from vault.decrypted_secrets where name = 'koshiyam_scraper_db_password'`.

## 3. Stripe

1. Activate your account for Bulgaria (company details, IBAN). Use **test mode** first.
2. *Settings → Public details*: Terms of Service URL `https://koshiyam.app/terms`, privacy
   policy `https://koshiyam.app/privacy` (Checkout asks customers to accept the terms).
3. *Settings → Billing → Customer portal*: enable cancellation and invoice history.
   *Settings → Billing → Subscriptions and emails*: enable "Send emails about upcoming renewals".
4. Create the products, prices and webhook:
   ```bash
   cd backend && npm ci
   STRIPE_SECRET_KEY=sk_test_... npm run stripe:setup
   ```
   It creates КоШиЯм Premium with €8/week, €20/month and €200/year prices and a webhook pointing at
   the Supabase Edge Function, and prints `STRIPE_WEBHOOK_SECRET`.
5. Supabase → *Edge Functions → Secrets*: add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.
   Until both are set the function answers `503 billing not configured` and Stripe retries.
6. Test the 48-hour refund: subscribe with card `4242 4242 4242 4242`, then cancel in the app —
   the payment is refunded and Premium ends immediately. Cancelling after 48 h keeps access until
   the end of the period. Repeat steps 4–5 with the live key before launch.

## 4. Vercel projects

**API — `koshiyam-api`**
1. *Add New → Project* → import `beezelbutt94/App`, **Root Directory `backend`** (region `fra1`
   comes from `vercel.json`).
2. Environment variables from `backend/.env.example`. Secrets target **Production only**: a preview deployment
   builds unreviewed branch code, so it must never hold a production secret. Public values (the Supabase URL and
   publishable key, `PUBLIC_BASE_URL`) may also target Preview. Required: `SUPABASE_URL`,
   `SUPABASE_SECRET_KEY` (or the legacy `SUPABASE_SERVICE_ROLE_KEY`), `PUBLIC_BASE_URL=https://api.koshiyam.app`,
   `CRON_SECRET` (at least 16 random characters). Billing: `STRIPE_SECRET_KEY`, `STRIPE_REQUIRE_TOS=1`,
   `APP_DEEP_LINK=koshiyam://billing`, `WEB_APP_URL=https://koshiyam.app`. Optional: AI (`ANTHROPIC_API_KEY` or the
   AI Gateway), feature switches, `BOARD_BRIDGE_SECRET`, `TINYFISH_API_KEY`, `SENTRY_DSN` — each is explained in the
   template. Mark secrets as *Sensitive*. A missing required value makes every endpoint answer
   `Invalid server configuration: <names>`.
   The daily AI product normalisation cron (`/api/cron/normalize`) is off unless
   `AI_NORMALIZATION_ENABLED=1`; set it only after AI credit is funded (it costs money per run).
3. Deploy, then open `https://<deployment>/api/health` — it should return `{"ok": true, ...}`.

**Website + admin — `koshiyam-web`**
1. *Add New → Project* → the same repository, **Root Directory `web`** (framework: Next.js).
2. Environment variables from `web/.env.example`: `API_BASE_URL=https://api.koshiyam.app`,
   `BOARD_BRIDGE_SECRET` (Sensitive, production only, same value as the API's) and `NEXT_PUBLIC_PLAY_STORE_URL`
   once the app is listed. The Supabase URL and public anon key have built-in defaults. **Never** give the website
   the Supabase service-role key: it forwards the signed-in user's own session to the API. The dashboard is
   founder-only in code; `ADMIN_EMAILS` and a website `STRIPE_SECRET_KEY` are not read.
3. Deploy and check `https://<deployment>/`, `/terms` and `/admin` (preview hosts may open `/admin`).

## 5. Domains (Vercel-managed `koshiyam.app`)

1. In Vercel team `bigar1234-7811`, connect `koshiyam.app`, `www.koshiyam.app` (308 redirect
   to the apex) and `admin.koshiyam.app` to **koshiyam-web**. Connect `api.koshiyam.app` to
   **koshiyam-api**. These assignments have been made for the migration.
2. This domain uses Vercel nameservers and managed DNS. Inspect each project's domain configuration;
   use the exact records Vercel returns if a correction is required. Do not copy old GoDaddy records
   or hardcoded IP addresses, and preserve any existing mail/verification records.
3. Verify HTTPS and valid DNS configuration for all four hosts, the API health endpoint, admin
   sign-in routing, legal pages and the hash of the actual APK download.
4. Keep the old API alias working for installed APKs; do not redirect API requests across hosts.
   Update Android API/website defaults and certificate-pin monitoring in the next accepted signed APK.
5. Vercel environment settings: API `PUBLIC_BASE_URL=https://api.koshiyam.app` and
   `APP_DOWNLOAD_URL=https://koshiyam.app/download/koshiyam.apk`; web
   `API_BASE_URL=https://api.koshiyam.app` (the older name `ADMIN_API_BASE_URL` still works). Redeploy reviewed code to apply changes.

## 6. Railway (price scrapers)

> **Not needed since 21 December 2026.** КоШиЯм only makes menus and recipes and does not use prices. Skip this
> section: `scrapers/railway.json` has no cron any more and the GitHub price workflows run only when started by
> hand. The steps below are kept for a manual run of the old pipeline.

1. https://railway.com → *New Project → Deploy from GitHub repo* → `beezelbutt94/App`,
   **Root Directory `scrapers`** (it picks up `Dockerfile` and `railway.json`).
2. Variable `DATABASE_URL` = `postgresql://koshiyam_scraper.<project-ref>:<password>@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`
   (step 2.5; the role can write only stores, products, prices and run logs). Optional:
   `FOCUS_EKATTE` (default `10135`, Varna — those stores are geocoded first), `SCRAPER_PROXY_URL`.
   The image ingests the official sources (`SCRAPER_SOURCES=kzp,kaufland,billa`, as the GitHub runner's default);
   switch to `SCRAPER_SOURCES=tinyfish` (with `TINYFISH_API_KEY` and a separate `TINYFISH_INGEST_SECRET`) only
   after the TinyFish rollout in `docs/PRICE_PIPELINE_AUDIT.md`.
3. Nothing is scheduled. Trigger a run manually; `select * from scraper_runs order by id desc` shows the result.
4. **BILLA**: its price list host forbids crawlers. Ask BILLA Bulgaria for written permission (or a
   data feed); only then set `BILLA_SCRAPE_PERMITTED=1`. Until then BILLA stores use estimated prices.

## 7. Monitoring and the maintenance agent

1. **Sentry** (optional but recommended): create projects *koshiyam-api* (Node) and
   *koshiyam-android*. Put the API DSN in Vercel `SENTRY_DSN`. For Android, set the repository variable
   `ANDROID_SENTRY_DSN` (GitHub → Settings → Secrets and variables → Actions → Variables; the CircleCI context
   variable of the same name for that pipeline), which the signed release build bakes in; local builds read
   `SENTRY_DSN` from `android/secrets.properties`. Personal data is not sent (no e-mails, IPs or allergies).
2. **GitHub → Settings → Secrets and variables → Actions** for `.github/workflows/maintenance.yml`:
   - secrets `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`;
   - optional secret `SENTRY_AUTH_TOKEN` (scopes `event:read`, `project:read`) and variable
     `SENTRY_ORG` (your organisation slug);
   - recommended secret `MAINTENANCE_GH_TOKEN`: a fine-grained token for this repository with
     *Contents* and *Pull requests* read/write. Without it the agent's PRs are opened with the
     default token, and GitHub does not run CI on those.
   - variable `ENABLE_PAID_MAINTENANCE_AGENT=true` lets Claude act on the brief (collection runs without it);
   - Create the label `maintenance-agent`, and protect `main` (require CI and **at least one approving review**)
     so nothing the agent proposes can merge without you. Use an Anthropic key reserved for this workflow, with
     a monthly spend limit: the agent runs the repository's tests, so code it writes can read that key.
3. Every day at 04:17 UTC the agent reads the last 24 h of errors, failed menus, failed Stripe webhooks
   and Sentry issues, plus *counts* of in-app reports (users' own words stay in the admin dashboard and never
   reach the agent). Price-collection runs and missing-shop requests are not incidents and are not read. It works with a read-only token
   and commits fixes to local `maintenance/<date>-<slug>` branches; a separate job, without the agent, pushes
   each valid branch (never one that changes `.github/`, `.circleci/`, `.claude/`, `.claude.json` or `.mcp.json`) and opens one
   PR per root cause; you review and merge. If that job fails after a branch is pushed (a missing
   `maintenance-agent` label, for example), run it again: it opens the pull requests that are missing.
   Every Monday it checks for a newer Claude model and opens
   an update PR. Run either job by hand from *Actions → Maintenance agent → Run workflow*.

## 8. Android app

1. Create `android/secrets.properties` (git-ignored):
   ```properties
   GOOGLE_WEB_CLIENT_ID=<web client id>.apps.googleusercontent.com
   SENTRY_DSN=
   KOSHIYAM_KEYSTORE=/path/to/upload.jks
   KOSHIYAM_KEYSTORE_PASSWORD=...
   KOSHIYAM_KEY_ALIAS=upload
   KOSHIYAM_KEY_PASSWORD=...
   ```
   `API_BASE_URL` (default `https://api.koshiyam.app`) and `WEBSITE_URL` (default
   `https://koshiyam.app`) only need setting for testing against another deployment.
2. Upload key: `keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`.
   Back it up safely; losing it blocks updates.
3. `cd android && ./gradlew bundleRelease` → `app/build/outputs/bundle/release/app-release.aab`.

## 9. Google Play — important payment rule

Google Play requires **Google Play Billing** for digital subscriptions bought inside an app. Paying
with Stripe inside the app is allowed in the EEA **only** through Google's
*alternative billing / external offers* programmes, which require enrolment in Play Console
(*Monetize → Alternative billing*), showing Google's disclosure screen, and paying Google a reduced
service fee. Options:

- **A (recommended for launch):** enrol in the EEA alternative billing programme and keep Stripe.
- **B:** sell subscriptions on the website (Stripe) and keep the app free to sign in to.
- **C:** use Google Play Billing for Play users (Stripe stays for web).

Decide this before submitting to Play; the current build uses Stripe Checkout in a Custom Tab.

Play listing checklist: privacy policy URL `https://koshiyam.app/privacy`, Data safety form
(e-mail, approximate location, health info = allergies, purchase history; encrypted in transit;
deletion available in-app), content rating, target audience 16+, screenshots in BG and EN.

## 10. Legal — before going live

- Fill every `[ПОЛЕ]` / `[FIELD]` in `web/content/legal/{bg,en}/*.md` (company, ЕИК, address,
  e-mails, launch date). The company name (Peshets LTD) is already filled in.
- Your clauses were merged into the Terms (v1.1) with three deliberate differences, because EU and
  Bulgarian consumer law would make the original wording unenforceable:
  1. **Refunds:** the 48-hour full refund is kept exactly as you wrote it, *and* the statutory
     14-day right of withdrawal stays (after 48 h it is refunded pro rata). It cannot be waived for
     consumers.
  2. **Liability:** "zero liability" became a cap (amounts paid in the last 12 months), with the
     exclusions the law requires (intent, gross negligence, death or injury).
  3. **Name:** the documents say КоШиЯм, not SmartPlate/BudgetBite.
- Have a Bulgarian consumer-law lawyer review the documents (14-day withdrawal right, 48-hour
  guarantee, GDPR art. 9 consent for allergies).
- Register the company as a VAT payer if required and configure Stripe Tax or invoices accordingly.
- Check each retailer's terms for use of their published prices; the KZP data is official open data.

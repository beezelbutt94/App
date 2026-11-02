# КоШиЯм — setup and launch guide

Everything in the repository is built and tested. What remains needs **your** accounts, keys and
legal details. Do the steps in order; each lists exactly what to copy where.

| Address | What runs there | Where it is hosted |
|---|---|---|
| `viraltrending.online` | Landing page + legal documents (`/terms`, `/privacy`, `/eula`, `/refund`, `/disclaimer`, English under `/en/…`) | Vercel project **koshiyam-web** (`web/`) |
| `admin.viraltrending.online` | Admin dashboard (MRR, scrapers, AI cost per user, errors) | same project **koshiyam-web** |
| `api.viraltrending.online` | App API (plans, billing, account deletion, crons) | Vercel project **koshiyam-api** (`backend/`) |
| `…supabase.co/functions/v1/stripe-webhook` | Stripe webhooks + automatic 48-hour refunds | Supabase Edge Function (already deployed) |
| Railway | Price scrapers, twice a day | Railway service (`scrapers/`) |

## 0. Clean up the old projects

Old projects from earlier attempts can only be deleted by you (the tools refuse to delete them):

- **Supabase** → https://supabase.com/dashboard → open each of `viralsync`, `provenly`,
  `Gemini-Suite` → *Project Settings → General → Delete project*.
- **Vercel** → https://vercel.com/bigar1234-7811 → for each of `viraltrending-landing`, `josh`,
  `unseen-reels`, `unseen-reels-static`, `provenly`, `provenly-web`, `provenly-classifier-test`,
  `api-server`, `mockup-sandbox`: *Settings → General → Delete Project*.
  Deleting **`viraltrending-landing` is required**: it currently owns `viraltrending.online`, and
  the domain can only be attached to the new project once it is free.
- **Stripe**: in your old account, archive any old products and delete old webhook endpoints
  (*Developers → Webhooks*), or create a fresh Stripe account for КоШиЯм.
- **GoDaddy DNS** (*My Products → viraltrending.online → DNS*): delete records left by earlier
  attempts (old CNAMEs, TXT verifications for services you no longer use). Keep the `NS` and
  `SOA` records and the apex `A` record `@ → 216.198.79.1` (Vercel). Step 5 adds the rest.

## 1. Google Cloud (Sign in with Google)

1. https://console.cloud.google.com → create project **koshiyam**.
2. *APIs & Services → OAuth consent screen*: External, app name "КоШиЯм", support e-mail,
   home page `https://viraltrending.online`, privacy policy `https://viraltrending.online/privacy`,
   terms `https://viraltrending.online/terms`, authorised domain `viraltrending.online`,
   scopes `email`, `profile`, `openid`.
3. *Credentials → Create OAuth client ID*:
   - **Web application** (used by Supabase and the app): redirect URI
     `https://vrmcostsvticqtyqycky.supabase.co/auth/v1/callback`. Copy the **client ID** and **secret**.
   - **Android**: package `bg.koshiyam.app` + the SHA-1 of your signing key
     (`keytool -list -v -keystore upload.jks`; add the Play App Signing SHA-1 later too).

## 2. Supabase (project `koshiyam`, already created)

1. *Authentication → Sign In / Providers → Google*: enable, paste the **Web** client ID and secret.
   Under *Authorized Client IDs* add the Web client ID (the app signs in with an ID token).
2. *Authentication → URL Configuration*: Site URL `https://viraltrending.online`; add redirect URLs
   `koshiyam://auth` (app) and `https://admin.viraltrending.online/admin/auth/callback` (dashboard).
3. *Authentication → Email*: keep "Confirm email" on. Configure custom SMTP (Resend, Brevo…)
   before accepting public registrations; the built-in sender has strict quotas and recipient restrictions.
   Verify the sending domain with the provider's exact DNS records (including DKIM and SPF) before switching.
   Signup uses the public Auth endpoint and sends its confirmation link back to `koshiyam://auth`;
   that redirect must be in the allowlist above. Never bypass email confirmation to work around mail limits.
   After changing mail or URL settings, test delivery to an external address, verify the link destination,
   and confirm that sign-in is denied until the email link is used. The default Site URL must not be localhost.
4. *Project Settings → API Keys*: copy the **service_role** key (servers only — never in the app).
5. *Project Settings → Database → Connection string → Session pooler*: copy it for the scrapers.

## 3. Stripe

1. Activate your account for Bulgaria (company details, IBAN). Use **test mode** first.
2. *Settings → Public details*: Terms of Service URL `https://viraltrending.online/terms`, privacy
   policy `https://viraltrending.online/privacy` (Checkout asks customers to accept the terms).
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
2. Environment variables (Production + Preview) from `backend/.env.example`: `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `STRIPE_SECRET_KEY`,
   `PUBLIC_BASE_URL=https://api.viraltrending.online`, `CRON_SECRET` (any long random string),
   `APP_DEEP_LINK=koshiyam://billing`, optionally `SENTRY_DSN`. Mark secrets as *Sensitive*.
3. Deploy, then open `https://<deployment>/api/health` — it should return `{"ok": true, ...}`.

**Website + admin — `koshiyam-web`**
1. *Add New → Project* → the same repository, **Root Directory `web`** (framework: Next.js).
2. Environment variables from `web/.env.example`: `SUPABASE_SERVICE_ROLE_KEY` (Sensitive),
   `ADMIN_EMAILS=bigar1234@gmail.com` (comma-separated), optionally `STRIPE_SECRET_KEY` (a
   restricted key with read access to Charges is enough) and `NEXT_PUBLIC_PLAY_STORE_URL` once the
   app is listed. The Supabase URL and public anon key have built-in defaults.
3. Deploy and check `https://<deployment>/`, `/terms` and `/admin` (preview hosts may open `/admin`).

## 5. Domains (GoDaddy DNS → Vercel)

1. Vercel → **koshiyam-web** → *Settings → Domains*: add `viraltrending.online`,
   `www.viraltrending.online` (set it to redirect to the apex) and `admin.viraltrending.online`.
2. Vercel → **koshiyam-api** → *Settings → Domains*: add `api.viraltrending.online`.
3. GoDaddy → DNS → add the records Vercel shows for each domain. Typically:

   | Type | Name | Value |
   |---|---|---|
   | A | `@` | `216.198.79.1` (already present) |
   | CNAME | `www` | `cname.vercel-dns.com` |
   | CNAME | `admin` | `cname.vercel-dns.com` |
   | CNAME | `api` | `cname.vercel-dns.com` |

   If Vercel shows a project-specific value (for example `…vercel-dns-0xx.com`) or asks for a
   `TXT _vercel` verification record, use exactly what it shows.
4. Wait until every domain shows *Valid Configuration* (certificates are issued automatically),
   then check `https://api.viraltrending.online/api/health` and
   `https://admin.viraltrending.online` (it redirects to the sign-in page).

## 6. Railway (price scrapers)

1. https://railway.com → *New Project → Deploy from GitHub repo* → `beezelbutt94/App`,
   **Root Directory `scrapers`** (it picks up `Dockerfile` and `railway.json`).
2. Variable `DATABASE_URL` = the Supabase session-pooler string from step 2.5. Optional:
   `FOCUS_EKATTE` (default `10135`, Varna — those stores are geocoded first), `SCRAPER_PROXY_URL`.
3. The cron runs at 01:30 and 13:30 UTC. Trigger the first run manually; the admin dashboard's
   *Scrapers* table (or `select * from scraper_runs order by id desc`) shows the result.
4. **BILLA**: its price list host forbids crawlers. Ask BILLA Bulgaria for written permission (or a
   data feed); only then set `BILLA_SCRAPE_PERMITTED=1`. Until then BILLA stores use estimated prices.

## 7. Monitoring and the maintenance agent

1. **Sentry** (optional but recommended): create projects *koshiyam-api* (Node) and
   *koshiyam-android*. Put the DSNs in Vercel `SENTRY_DSN` and `android/secrets.properties`
   `SENTRY_DSN`. Personal data is not sent (no e-mails, IPs or allergies).
2. **GitHub → Settings → Secrets and variables → Actions** for `.github/workflows/maintenance.yml`:
   - secrets `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`;
   - optional secret `SENTRY_AUTH_TOKEN` (scopes `event:read`, `project:read`) and variable
     `SENTRY_ORG` (your organisation slug);
   - recommended secret `MAINTENANCE_GH_TOKEN`: a fine-grained token for this repository with
     *Contents* and *Pull requests* read/write. Without it the agent's PRs are opened with the
     default token, and GitHub does not run CI on those.
   - Create the label `maintenance-agent`, and protect `main` (require CI and one review) so
     nothing the agent proposes can merge without you.
3. Every day at 04:17 UTC the agent reads the last 24 h of errors, failed scraper runs, failed
   menus, failed Stripe webhooks and Sentry issues. When there is something to fix it opens one PR
   per root cause; you review and merge. Every Monday it checks for a newer Claude model and opens
   an update PR. Run either job by hand from *Actions → Maintenance agent → Run workflow*.
   Scraper failures are read from `scraper_runs` in the database, so no Railway token is needed.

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
   `API_BASE_URL` (default `https://api.viraltrending.online`) and `WEBSITE_URL` (default
   `https://viraltrending.online`) only need setting for testing against another deployment.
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

Play listing checklist: privacy policy URL `https://viraltrending.online/privacy`, Data safety form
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

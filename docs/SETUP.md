# КоШиЯм — setup and launch guide

Everything in the repository is built and tested. What remains needs **your** accounts, keys and
legal details. Do the steps in order; each lists exactly what to copy where.

## 0. Clean up the old projects

Old projects from earlier attempts can only be deleted by you (the tools refuse to delete them):

- **Supabase** → https://supabase.com/dashboard → open each of `viralsync`, `provenly`,
  `Gemini-Suite` → *Project Settings → General → Delete project*.
- **Vercel** → https://vercel.com/bigar1234-7811 → for each of `viraltrending-landing`, `josh`,
  `unseen-reels`, `unseen-reels-static`, `provenly`, `provenly-web`, `provenly-classifier-test`,
  `api-server`, `mockup-sandbox`: *Settings → General → Delete Project*.
- **Stripe**: in your old account, archive any old products and delete old webhook endpoints
  (*Developers → Webhooks*), or create a fresh Stripe account for КоШиЯм.

## 1. Google Cloud (Sign in with Google)

1. https://console.cloud.google.com → create project **koshiyam**.
2. *APIs & Services → OAuth consent screen*: External, app name "КоШиЯм", support e-mail, the
   privacy policy URL `https://<your-api>/legal/privacy/bg`, scopes `email`, `profile`, `openid`.
3. *Credentials → Create OAuth client ID*:
   - **Web application** (used by Supabase and the app): redirect URI
     `https://vrmcostsvticqtyqycky.supabase.co/auth/v1/callback`. Copy the **client ID** and **secret**.
   - **Android**: package `bg.koshiyam.app` + the SHA-1 of your signing key
     (`keytool -list -v -keystore upload.jks`; add the Play App Signing SHA-1 later too).

## 2. Supabase (project `koshiyam`, already created)

1. *Authentication → Sign In / Providers → Google*: enable, paste the **Web** client ID and secret.
   Under *Authorized Client IDs* add the Web client ID (the app signs in with an ID token).
2. *Authentication → URL Configuration*: Site URL `https://<your-api>`; add redirect URL `koshiyam://auth`.
3. *Authentication → Email*: keep "Confirm email" on. Optionally set up custom SMTP (Resend, Brevo…)
   so confirmation e-mails come from your domain.
4. *Project Settings → API*: copy the **service_role** key (backend only — never in the app).
5. *Project Settings → Database → Connection string → Session pooler*: copy it for the scrapers.

## 3. Stripe

1. Activate your account for Bulgaria (company details, IBAN). Use **test mode** first.
2. *Settings → Public details*: set the Terms of Service URL `https://<your-api>/legal/terms/bg`
   (required because Checkout asks customers to accept it).
3. *Settings → Billing → Customer portal*: enable cancellation and invoice history.
   *Settings → Billing → Subscriptions and emails*: enable "Send emails about upcoming renewals".
4. After the backend is deployed (step 4):
   ```bash
   cd backend
   STRIPE_SECRET_KEY=sk_test_... PUBLIC_BASE_URL=https://<your-api> npm run stripe:setup
   ```
   It creates the product, the €8/week, €20/month and €200/year prices and the webhook, and prints
   `STRIPE_WEBHOOK_SECRET`.

## 4. Vercel (backend)

1. *Add New → Project* → import `beezelbutt94/App`, **Root Directory `backend`**, region Frankfurt.
2. Environment variables (Production + Preview) from `backend/.env.example`:
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `STRIPE_SECRET_KEY`,
   `STRIPE_WEBHOOK_SECRET`, `PUBLIC_BASE_URL`, `CRON_SECRET`, `APP_DEEP_LINK=koshiyam://billing`.
3. Deploy, then open `https://<your-api>/api/health` — it should return `{"ok": true, ...}`.
   Plan generation runs in the background for up to 300 s (Vercel Pro allows longer if needed).

## 5. Railway (price scrapers)

1. https://railway.com → *New Project → Deploy from GitHub repo* → `beezelbutt94/App`,
   **Root Directory `scrapers`** (it picks up `Dockerfile` and `railway.json`).
2. Variable `DATABASE_URL` = the Supabase session-pooler string from step 2.5.
3. The cron runs at 01:30 and 13:30 UTC. Trigger the first run manually; check
   `select * from scraper_runs order by id desc` in Supabase. The first runs also geocode stores.
4. **BILLA**: its price list host forbids crawlers. Ask BILLA Bulgaria for written permission (or a
   data feed); only then set `BILLA_SCRAPE_PERMITTED=1`. Until then BILLA stores use estimated prices.

## 6. Android app

1. Create `android/secrets.properties` (git-ignored):
   ```properties
   API_BASE_URL=https://<your-api>
   GOOGLE_WEB_CLIENT_ID=<web client id>.apps.googleusercontent.com
   KOSHIYAM_KEYSTORE=/path/to/upload.jks
   KOSHIYAM_KEYSTORE_PASSWORD=...
   KOSHIYAM_KEY_ALIAS=upload
   KOSHIYAM_KEY_PASSWORD=...
   ```
2. Upload key: `keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`.
   Back it up safely; losing it blocks updates.
3. `cd android && ./gradlew bundleRelease` → `app/build/outputs/bundle/release/app-release.aab`.

## 7. Google Play — important payment rule

Google Play requires **Google Play Billing** for digital subscriptions bought inside an app. Paying
with Stripe inside the app is allowed in the EEA **only** through Google's
*alternative billing / external offers* programmes, which require enrolment in Play Console
(*Monetize → Alternative billing*), showing Google's disclosure screen, and paying Google a reduced
service fee. Options:

- **A (recommended for launch):** enrol in the EEA alternative billing programme and keep Stripe.
- **B:** sell subscriptions on a website (Stripe) and keep the app free to sign in to.
- **C:** use Google Play Billing for Play users (Stripe stays for web).

Decide this before submitting to Play; the current build uses Stripe Checkout in a Custom Tab.

Play listing checklist: privacy policy URL, Data safety form (e-mail, approximate location, health
info = allergies, purchase history; encrypted in transit; deletion available in-app), content rating,
target audience 16+, screenshots in BG and EN.

## 8. Legal — before going live

- Fill every `[ПОЛЕ]` / `[FIELD]` in `backend/legal/{bg,en}/*.md` (company, ЕИК, address, e-mails).
- Have a Bulgarian consumer-law lawyer review the documents (14-day withdrawal right, 48-hour
  guarantee, GDPR art. 9 consent for allergies).
- Register the company as a VAT payer if required and configure Stripe Tax or invoices accordingly.
- Check each retailer's terms for use of their published prices; the KZP data is official open data.

# КоШиЯм web — koshiyam.app

One Next.js 16 project serves two hosts (see `proxy.ts` and `lib/routing.ts`):

| Host | Serves |
|---|---|
| `koshiyam.app` | BG landing page `/`, EN landing `/en`, signed-in user menu viewer `/app`, legal documents `/terms` `/privacy` `/eula` `/refund` `/disclaimer` (EN under `/en/…`) |
| `admin.koshiyam.app` | Admin dashboard (`app/(admin)/admin`), served at the host root |

`/admin` returns 404 on the public host. Preview (`*.vercel.app`) and `localhost` can open `/admin` directly.

## Download and onboarding

The landing page is the entry point for the **whole KoShiYam platform**, not just the APK.
The global navigation and hero expose `/app` (user dashboard), `/app/login` (account sign-in),
and `#download` (Android APK/Play link) in BG/EN, including on mobile.
The current web application allows viewing existing menus and grocery lists; only the Android
app can generate new menus until the authenticated web editor is implemented and tested.
The `#faq` section covers subscriptions, refunds, platforms, offline use and allergy limitations.
Leave `NEXT_PUBLIC_PLAY_STORE_URL` empty until a public listing exists; downloads then use the
bundled signed APK. Update `lib/download.ts` when replacing the APK. Play instructions apply when
a listing URL is configured.

## Legal documents

The Markdown sources live in `content/legal/{bg,en}/` and are rendered at build time. Fill the
`[COMPANY NAME]`-style placeholders and have a lawyer review them before launch. The Android app
links to these pages.

## User web app (first functional slice)

- `/app/login` supports the same Supabase Google OAuth and existing email/password account as Android.
- `/app/auth/callback` exchanges the PKCE code with session cookies and redirects to `/app` (or the exact allowlisted recovery page); `/app/sign-out` clears the session.
- The login screen can request password recovery; `/app/password-reset` accepts the verified PKCE recovery session, checks password strength against backend policy, and signs out after updating the password. Error messages do not disclose whether an email has an account.
- All `/app` responses use `Cache-Control: private, no-store`; CDN rules must never override this for authenticated routes.
- `/app` is server-side authenticated and reads only the signed-in user's menu history (up to 12) and the latest ready menu's grocery lines (up to 100) through user-scoped Supabase RLS.
- The user web view deliberately does **not** generate/edit plans, change payments, or offer purchases yet. Those operations require an authenticated onboarding/editor flow and release testing. Shopping quantities are shown as recorded; the source-quality fixes are tracked separately.

**Owner configuration:** Add `https://koshiyam.app/app/auth/callback` and the recovery redirect variant `https://koshiyam.app/app/auth/callback?next=%2Fapp%2Fpassword-reset` (or an explicitly scoped allowlist pattern matching both) to Supabase Auth → URL Configuration → Redirect URLs. This URL is a *Supabase redirect target*, **not** a Google Cloud OAuth redirect URI: the latter remains `https://vrmcostsvticqtyqycky.supabase.co/auth/v1/callback`. Add development/preview callback URLs only for trusted environments. Do not expose service-role credentials to the public website.

## Admin dashboard

Sign-in uses Supabase Auth (Google, email/password, or a magic link; accounts are never created here). Access is
granted only to the founder's confirmed e-mail, which is fixed in code (`lib/adminAccess.ts`, and again in the API's
`backend/src/adminAuth.ts`), and only while that user ID has an `app_admins` grant. No deployment setting can add a
second dashboard user: `ADMIN_EMAILS` is not read.
The website checks its own grant through the session-bound `am_i_admin` RPC; it needs no service-role key.
Dashboard data is fetched from the
KoShiYam API server, which verifies the session JWT and database administrator permission before
using its existing service-role key to query the `admin_*` SQL functions:

- MRR, active subscriptions by plan, users, refunds, menus, AI cost per menu
- Scraper success rate per chain (7 days) with the last error
- AI token cost per user (30 days)
- Unresolved errors grouped by fingerprint, with a **Resolve** action
- Failed Stripe webhook events, and (optional) Stripe 30-day gross/refunds

For Google sign-in, add `https://admin.koshiyam.app/admin/auth/callback` to
**Supabase → Authentication → URL Configuration → Redirect URLs**.

## Develop

```bash
cp .env.example .env.local   # configure public auth values and API_BASE_URL
npm install
npm run dev                  # http://localhost:3000 and http://localhost:3000/admin
npm run typecheck && npm test && npm run build
```

For development, set `API_BASE_URL` to the KoShiYam API address (the older name `ADMIN_API_BASE_URL` still works). Never put the Supabase service-role key into `NEXT_PUBLIC_` variables.

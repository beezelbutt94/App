# КоШиЯм web — viraltrending.online

One Next.js 16 project serves two hosts (see `proxy.ts` and `lib/routing.ts`):

| Host | Serves |
|---|---|
| `viraltrending.online` | BG landing page `/`, EN landing `/en`, legal documents `/terms` `/privacy` `/eula` `/refund` `/disclaimer` (EN under `/en/…`) |
| `admin.viraltrending.online` | Admin dashboard (`app/(admin)/admin`), served at the host root |

`/admin` returns 404 on the public host. Preview (`*.vercel.app`) and `localhost` can open `/admin` directly.

## Download and onboarding

Hero and pricing actions lead to `#download`, with installation guidance and setup steps in BG/EN.
The `#faq` section covers subscriptions, refunds, platforms, offline use and allergy limitations.
Leave `NEXT_PUBLIC_PLAY_STORE_URL` empty until a public listing exists; downloads then use the
bundled signed APK. Update `lib/download.ts` when replacing the APK. Play instructions apply when
a listing URL is configured.

## Legal documents

The Markdown sources live in `content/legal/{bg,en}/` and are rendered at build time. Fill the
`[COMPANY NAME]`-style placeholders and have a lawyer review them before launch. The Android app
links to these pages.

## Admin dashboard

Sign-in uses Supabase Auth (Google, email/password, or a magic link; accounts are never created here). Access is
granted only to a confirmed e-mail listed in `ADMIN_EMAILS` whose user ID has an `app_admins` grant.
The website checks its own grant through the session-bound `am_i_admin` RPC; it needs no service-role key.
Dashboard data is fetched from the
KoShiYam API server, which verifies the session JWT and database administrator permission before
using its existing service-role key to query the `admin_*` SQL functions:

- MRR, active subscriptions by plan, users, refunds, menus, AI cost per menu
- Scraper success rate per chain (7 days) with the last error
- AI token cost per user (30 days)
- Unresolved errors grouped by fingerprint, with a **Resolve** action
- Failed Stripe webhook events, and (optional) Stripe 30-day gross/refunds

For Google sign-in, add `https://admin.viraltrending.online/admin/auth/callback` to
**Supabase → Authentication → URL Configuration → Redirect URLs**.

## Develop

```bash
cp .env.example .env.local   # configure public auth values and ADMIN_API_BASE_URL
npm install
npm run dev                  # http://localhost:3000 and http://localhost:3000/admin
npm run typecheck && npm test && npm run build
```

For development, set `ADMIN_API_BASE_URL` to the KoShiYam API address. Its `DASHBOARD_ADMIN_EMAILS` may optionally override the backend owner allowlist. Never put the Supabase service-role key into `NEXT_PUBLIC_` variables.

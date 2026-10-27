# КоШиЯм web — viraltrending.online

One Next.js 16 project serves two hosts (see `proxy.ts` and `lib/routing.ts`):

| Host | Serves |
|---|---|
| `viraltrending.online` | BG landing page `/`, EN landing `/en`, legal documents `/terms` `/privacy` `/eula` `/refund` `/disclaimer` (EN under `/en/…`) |
| `admin.viraltrending.online` | Admin dashboard (`app/(admin)/admin`), served at the host root |

`/admin` returns 404 on the public host. Preview (`*.vercel.app`) and `localhost` can open `/admin` directly.

## Legal documents

The Markdown sources live in `content/legal/{bg,en}/` and are rendered at build time. Fill the
`[COMPANY NAME]`-style placeholders and have a lawyer review them before launch. The Android app
links to these pages.

## Admin dashboard

Sign-in uses Supabase Auth (Google or a magic link; accounts are never created here). Access is
granted only to a confirmed e-mail listed in `ADMIN_EMAILS`. Data is read server-side with the
service-role key through the `admin_*` SQL functions (migration `…0700_observability.sql`):

- MRR, active subscriptions by plan, users, refunds, menus, AI cost per menu
- Scraper success rate per chain (7 days) with the last error
- AI token cost per user (30 days)
- Unresolved errors grouped by fingerprint, with a **Resolve** action
- Failed Stripe webhook events, and (optional) Stripe 30-day gross/refunds

For Google sign-in, add `https://admin.viraltrending.online/admin/auth/callback` to
**Supabase → Authentication → URL Configuration → Redirect URLs**.

## Develop

```bash
cp .env.example .env.local   # fill SUPABASE_SERVICE_ROLE_KEY for the dashboard
npm install
npm run dev                  # http://localhost:3000 and http://localhost:3000/admin
npm run typecheck && npm test && npm run build
```

# Handoff: GoDaddy → Vercel domain connection, and the open BudgetBite items

From the StudioForge session (MurkyThirdOffice), 2026-10-27. These are the live values I read from
Vercel and public DNS today. No secrets are included.

## 1. Domain connection (GoDaddy DNS for `viraltrending.online`)

The nameservers are GoDaddy's (`ns67/ns68.domaincontrol.com`), so the records are edited in GoDaddy:
*My Products → viraltrending.online → DNS*.

| Host | Vercel project | State in Vercel | GoDaddy record to add |
|---|---|---|---|
| `admin.viraltrending.online` | `koshiyam-web` | attached, **misconfigured** (no DNS record) | `CNAME admin → 3b0bfbe33a178ce6.vercel-dns-017.com` |
| `api.viraltrending.online` | `koshiyam-api` | attached, **misconfigured** (no DNS record) | `CNAME api → 9a65254d886c6c8c.vercel-dns-017.com` |
| `viraltrending.online` (apex) | still **`viraltrending-landing`** | verified; `A @ → 216.198.79.1` | keep the A record; move the domain (below) |
| `www.viraltrending.online` | still **`viraltrending-landing`** (308 → apex) | `CNAME www → 1b0aaff80d1e77fd.vercel-dns-017.com` | keep; use whatever Vercel shows after the move |

If GoDaddy refuses a CNAME, the fallback is `cname.vercel-dns.com`. The A-record alternative is
`216.198.79.1` + `64.29.17.1`.

**Moving the apex to `koshiyam-web`:** Vercel → `viraltrending-landing` → *Settings → Domains* →
remove `viraltrending.online` and `www.viraltrending.online` (or delete the project, see
`docs/SETUP.md` step 0). Then add both in `koshiyam-web`, with `www` redirecting to the apex. The
existing `A @ → 216.198.79.1` record already points at Vercel, so DNS does not change for the apex.

**Do not touch these:**
- `CNAME studio → c94lft7a.up.railway.app`: StudioForge AI is live there.
- **`/ads.txt` on the apex.** StudioForge's AdSense needs the apex to keep serving exactly this line:
  ```
  google.com, pub-7861953801165225, DIRECT, f08c47fec0942fa0
  ```
  Today it comes from `viraltrending-landing`. Before the apex moves, add it as `web/public/ads.txt`
  in this repo. If it goes missing, AdSense stops serving on studio.viraltrending.online.
- There is a stray apex `TXT` record whose value is `1b0aaff80d1e77fd.vercel-dns-017.com`. It is
  harmless; delete it only if Vercel doesn't ask for it.

After the records are in, check the domains with Vercel `get_domain_config` (`misconfigured: false`),
then open `https://api.viraltrending.online/api/health` and `https://admin.viraltrending.online`.

## 2. The BudgetBite directive: what main already covers, and what is open

The owner pasted a "BudgetBite / SmartPlate" five-phase directive into the StudioForge session. It
describes this app. Most of it is already on `main`: Credential Manager Google sign-in, the
strong-password rule, APK download headers, the schema with row-level security, the scrapers, the
four AI roles with the swap endpoint, the admin dashboard, BG/EN, Room, WorkManager, the Stripe
€8/€20/€200 prices with a trial, the 48 h refund Edge Function, and R8.

Still open against the directive:
- **Agent 4, the viral engine:** TikTok/YouTube recipe ingestion through official APIs, with each
  recipe costed at local supermarkets. Needs a `viral_recipes` table and a viral feed in the app.
- **App hardening:** SSL pinning (OkHttp `CertificatePinner` / network security config with backup
  pins) and EncryptedSharedPreferences for tokens.
- **Fastlane** lane for Play Store upload.
- **PostGIS** for `stores` (the directive asks for it; today stores use plain lat/lng).
- **Scrape schedule:** the directive says 02:00. Railway runs at 01:30 and 13:30 UTC.
- **APK filename:** the directive says `BudgetBite.apk`; the site serves `koshiyam.apk`. Confirm
  the brand with the owner before renaming.
- **Supabase Auth:** set Site URL `https://viraltrending.online` in the dashboard (SETUP.md step 2).
  `supabase/config.toml` still says `https://koshiyam-api.vercel.app`.
- **Not to build:** "rotating residential proxies" for scraping. That is anti-bot evasion. Keep the
  KZP open data, the permitted sources, and the BILLA permission route.

# Primary domain migration — 3 November 2026

Owner request: move KoShiYam to the newly purchased `koshiyam.app`. This changes the project URLs,
not its Android application ID (`bg.koshiyam.app`), signing identity, Supabase project, database,
Stripe webhook endpoint, Vercel projects or Railway scraper service. Base44 and StudioForge are separate.

## Connected in Vercel

| Host | Project | Behavior |
|---|---|---|
| `koshiyam.app` | `koshiyam-web` | Website, legal documents, APK download |
| `www.koshiyam.app` | `koshiyam-web` | 308 redirect to the apex |
| `admin.koshiyam.app` | `koshiyam-web` | Existing authenticated dashboard |
| `api.koshiyam.app` | `koshiyam-api` | Existing API, billing returns, version policy |

Team: `team_hyr7pAAJVw002WkHgFbG9Lfk`. The registration is verified and its authoritative DNS is
Vercel-managed. The existing managed apex/wildcard records were sufficient; no unrelated DNS or
mail records were deleted. DNS inspection reports valid API/admin configuration.

Vercel settings updated for production/preview/development:

- API `PUBLIC_BASE_URL=https://api.koshiyam.app`.
- API `APP_DOWNLOAD_URL=https://koshiyam.app/download/koshiyam.apk`.
- Web `ADMIN_API_BASE_URL=https://api.koshiyam.app`.

Production redeploys apply those settings to the already-reviewed main source `76c41cd`:
API `dpl_2Av3TZFgrdNxa1etnHb7ee8zLvyV`; web `dpl_2KUcqneQcvYuHVVQXnjcsbXqvVnG`.
Both redeploys reached READY with the intended new and legacy custom aliases.
Source footer/legal/metadata changes in this migration branch still require normal PR integration.

## Hosted Auth configuration — owner confirmed saved

The connected Supabase tools expose database/functions but not hosted Auth URL configuration, and
no Management API credential is available in this workspace. The owner confirmed saving the Site URL
and redirect entries listed below on 3 November. That confirmation does not establish SMTP delivery
or a successful complete registration flow. Updating `supabase/config.toml` only
updates local configuration; it does not change the hosted Auth service.

In [Supabase Auth URL Configuration](https://supabase.com/dashboard/project/vrmcostsvticqtyqycky/auth/url-configuration):

- Set **Site URL** to `https://koshiyam.app`.
- Add exact redirect URLs `koshiyam://auth`, `https://koshiyam.app`, and
  `https://admin.koshiyam.app/admin/auth/callback`.
- Retain `https://admin.viraltrending.online/admin/auth/callback` and the old site redirect during
  migration so already-issued links remain usable. Never add unrestricted production wildcards.
- Keep email confirmation required. Test actual external email delivery, its redirect destination,
  and refusal of sign-in before confirmation; the domain connection does not prove email acceptance.

For the existing KoShiYam Google OAuth project, update its home/privacy/terms/authorized-domain
settings to the new domain. Its Supabase callback remains
`https://vrmcostsvticqtyqycky.supabase.co/auth/v1/callback`; Android package/certificate stay the same.
Do not create or reuse an unrelated application's OAuth credentials. Google login was disabled at
last verification and is not made operational by this migration.

The KoShiYam-specific Stripe legal/portal settings must use `https://koshiyam.app/terms` and
`https://koshiyam.app/privacy`. Preserve unrelated products/account-wide settings in a shared Stripe
account. The webhook stays on the same Supabase Edge Function; no customer charge is part of this work.
No support mailbox or transactional sender has been created by buying/connecting the domain. Configure
an actual mail provider and its exact DKIM/SPF/MX records before advertising mail at this domain.

## Existing installations and release acceptance

Keep `api.viraltrending.online` serving the API directly. Existing APKs have that hostname compiled
in and must continue to work until users install an accepted signed update. Keep its pin monitoring
alongside the new API domain. The old admin alias is retained while Auth redirects are transitioned.
Do not alter StudioForge, old-domain email/DNS, its `ads.txt`, or unrelated Vercel/Railway projects.

The existing public download remains 1.3.9/code 13, SHA-256
`f6ec0359a56802d9e09db8d72a763ba417e976480f67f0121ac9247b540177e0`.
A live download from the new apex passed MIME/disposition/size/hash verification. No minimum-version
increase, forced update, APK replacement or launch approval is included in this domain migration.
The locally signed candidate built from `76c41cd` predates the new Android URL defaults; a subsequent
accepted signed build is required to carry those defaults. All launch acceptance gates remain in force.

## Validation of the migration branch

- Backend typecheck and all 181 tests pass; the version policy now asserts the new download URL.
- Web typecheck and all 25 tests pass, including public/admin routes on the new hostnames and
  continued download access through legacy hosts. Production build passes under Node 22.23.4,
  matching the CI major. The local Node 24 build failed at Next.js CLI `--showConfig` parsing;
  switching to the CI runtime resolved that local build failure without source/dependency changes.
- Android release unit tests pass (18 tests) with the new API/website defaults.
- Publication/acceptance safety tests pass (17 tests); repository secret scan reports zero findings.
- Live new/legacy API health is 200; unauthenticated admin API is 401 on both. Both version endpoints
  return the new primary download URL while preserving latest code 13 and minimum code 1.
- Local outbound TLS inspection is intercepted by the managed environment's proxy. It cannot
  establish the public CA pin chain; the independent certificate-pins CI job must validate it.

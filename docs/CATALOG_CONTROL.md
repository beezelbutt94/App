# KoShiYam Catalog Control (authenticated web workspace)

> **Status on 21 December 2026: removed.** КоШиЯм only makes menus and recipes, so the founder's product and
> price catalogue (`/admin/catalog`, `web/lib/catalogModel.ts`, `web/lib/catalogData.ts`) is gone. The old address
> redirects to `/admin/status`, which keeps the tiles that were not about prices: API, recipe library, AI gateway,
> open errors and tickets, Google sign-in and the Android version. What follows describes the workspace as it was.

URL once deployed: https://admin.koshiyam.app/admin/catalog
Owner access: confirmed Supabase session, web owner allowlist AND `am_i_admin()` grant;
the route is protected both by `web/proxy.ts` and `requireAdmin()`.
No service-role key is exposed to this website or its browser bundle.

## Scope, real data and special categories

The site operates against the EXISTING `products`, `prices`, `ingredients`
and `chains` tables in Supabase project `vrmcostsvticqtyqycky`.
It does not assume that every Kaufland product has been ingested.
As of 3 November 2026, the database has **4,116 Kaufland** product records,
**836** ingredient-linked (20.3%), and **15,791** product records across 10 chains.
These are observed row counts, not a promise of full retailer catalog coverage.
The live page calculates newer totals from the database.

Implemented site capabilities:
- Paginated database-side search (48 records/page), chain and ingredient category filters.
- Special category filters for name-label hints (organic/bio, vegan, gluten-free,
  lactose-free, baby, seasonal) and sold-by-weight. Promotion and loyalty status
  come from price fields and operate only on currently fetched page data.
- Per-row price (EUR), loyalty price, date, source and historical change only
  when observations refer to the SAME shop. Pricing does not imply inventory.
- Three evidence statuses: `confirmed` = mapped ingredient plus a fresh,
  valid non-quarantined price record; `tentative` = incomplete mapping,
  stale price or partial history; `missing` = no valid current price.
  These are DATA integrity statuses. "Confirmed" NEVER means verified shelf stock,
  accredited organic/vegan/allergen-safe status or guaranteed checkout pricing.
- Favorites across page navigation, 4-product comparisons, queued integration
  candidates and a three-stage planning board (`backlog`, `review`, `ready`).
  These lists are stored **only in that browser's localStorage**; they are not
  synced, shared across users or automatically written to Supabase.
- Prioritization of unmapped products by chain, highlighting Kaufland,
  with direct links to product drilldowns.
- Progress/status panel with live API health, data freshness per chain,
  Google provider status, existing admin error counts and launch-gate links.
  Launch remains HOLD independently of whether the catalog looks complete.

## Pipeline and future imports

Existing `scrapers.yml` / `scrapers/koshiyam_scrapers` are the ONLY scheduled
writers; the catalog browser is intentionally read-only. New retail sources can be
added as adapters, normalized against the product and ingredient schema,
validated for non-null positive prices, source/date/chain provenance,
retailer access terms and deduplication, then checked in a scraper dry-run.
A reviewed PR, tested migration (if needed), and successful first production
ingestion must precede marketing claims of full availability.

The integration planner is an owner-facing triage queue, not an authenticated
write API. Persisting shared favorites or integration approval requires a
separate server/RLS design; do not bypass the existing privileged workflow
to save administrative annotations.

## Readiness and security constraints

- `/admin/catalog` requires the existing `requireAdmin()` authorization before
  any Supabase requests. Product and price reads still run under the user's
  ordinary RLS-protected Supabase session.
- The public website `koshiyam.app` does not expose catalog administration.
- Server-side query parameters are bounded to 75 search characters, known
  chains and known categories; PostgREST wildcard punctuation is stripped.
- Price-history query retrieves at most 1,000 recent nonquarantined records per
  page; if the result reaches that cap, all `confirmed` statuses downgrade to
  `tentative` to avoid false precision. Product totals come from live
  count queries; a failed count query is an error, not a fabricated zero.
- API/Google/incident unavailability is shown as UNKNOWN, not healthy.
- Signing identity, production email/Google OAuth, paid billing sandbox/live
  acceptance, actual device install/upgrade, and approved legal text remain
  outstanding according to `docs/LAUNCH_CHECKLIST.md`.

## Code and tests

- `web/lib/catalogModel.ts` — deterministic, reusable price and confidence rules
- `web/lib/catalogData.ts` — SSR auth-bound paginated catalogue reads
- `web/app/(admin)/admin/catalog/page.tsx` — owner gate, live readiness
- `web/app/(admin)/admin/catalog/CatalogWorkspace.tsx` — interactive client
- `web/test/catalogModel.test.ts` — confidence, price history and input regression tests

Validate: `cd web && npm ci && npm run typecheck && npm test && npm run build`.
CI is a build check, not evidence of successful payment or Android login.

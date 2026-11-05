# KoShiYam web + Android completion contract (2026-11-05)

Status: PROPOSED. This document does not authorize a production deployment, migration or signed APK release.

## System boundaries
- **Supabase** owns identity, households, roles, recipe versions, plans, grocery events and RLS. Every client uses its own authenticated session; service-role credentials stay server-only.
- **TypeScript backend** owns the authoritative planner, allergen/unit validation, price provenance, pack arithmetic, idempotent plan operations and billing. LLM output is an untrusted candidate, never a persisted or priced truth.
- **Next.js web** exposes onboarding, weekly planning, recipes, store selection, pantry, grocery list, CSV/print and account settings; admin/media/forum remain web-only, isolated behind server-enforced permissions.
- **Kotlin/Compose Android** exposes the essential subset: onboarding, preferences, menus, recipes, groceries, stores, pantry and profile. Room stores published recipe snapshots, menu views and offline grocery operations; WorkManager performs authenticated, bounded retries.
- **Scraper/worker plane** captures dated retailer offers into quarantine, deduplicates by content hash, normalizes known products deterministically and routes uncertain matches to review. No scraped or AI-proposed allergen claims are automatically verified.

## Shared domain contract
- Canonical identifiers: Supabase auth user ID, household ID, recipe UUID + immutable version, ingredient slug, store ID, plan ID + revision, grocery item ID, operation UUID.
- All prices are decimal EUR, carrying source, observation time, valid-through date, pack unit, store and estimate status. Unknown is never zero; baseline is not an observed price.
- Recipe quantities are dimension-checked against ingredient base units; food-label allergens require independently reviewed evidence. Missing evidence fails closed for allergy-sensitive plans.
- Plans must validate exact requested day/meal coverage, adult/child portions, diet groups, realistic grocery needs, expiration and full-pack costs before persistence.
- Offline edits are append-only operations with stable idempotency keys. Server revision conflicts are explicit; no silent overwrite or destructive Room migration.

## Navigation and design tokens
- Web primary navigation: Home, Week, Recipes, Groceries, Stores, Profile. Desktop may add pantry/calendar export; community/media/admin are separate web sections.
- Android bottom navigation: Home, Week, Groceries, Profile. Recipes and stores are reached contextually.
- Keep existing web CSS variables as the source of truth for semantic colors (surface, text, muted, brand, danger, promo), and map them to Material3 Compose color roles. Text labels accompany status colors; 44+ CSS px / 48dp touch targets; WCAG AA contrast and keyboard/screen-reader navigation.
- Progressive disclosure: primary actions visible; detailed macros, multiple-store routing, swaps and cost breakdown one level deeper. Always display source/freshness and allergy uncertainty.

## Ordered implementation increments
1. **P0 release integrity**: restore required CI contexts on merge candidates, preserve branch rules, choose one signing lineage and block publication until all 13 acceptance gates pass.
2. **P0 identity**: web email signup, confirmation/reset, Google OAuth callback and Android Credential Manager tested against one Supabase account; server-enforced founder/admin RBAC.
3. **P0 correctness**: integrate unit/add-on validation, whole-piece rounding, realistic shopping quantities, 10 deterministic menu scenarios, allergy-negative fixtures, price source/expiry disclosure.
4. **P1 unified sync**: wire existing Room v6 recipe delta client to lifecycle and WorkManager; verify app upgrade with unsynced grocery ticks and household revocation; add revisioned grocery operations.
5. **P1 web parity**: interactive week planning, grocery check-off, recipe detail and pantry with shared backend endpoints; mobile stays intentionally lighter.
6. **P1 visual quality**: accessible responsive components, loading/empty/error/offline states, visual regression screenshots on desktop and Android.
7. **P2 operations**: ingestion freshness SLO, budget limits, queue dead-letter alerts, user-safe telemetry, GDPR deletion and Stripe reconciliation.

## Acceptance and rollback
- Each increment gets focused unit tests, full relevant suites, typecheck/build, staged E2E, security review and evidence attached to a PR.
- No feature flag defaults to enabled for incomplete migrations or catalogue data.
- Stop on unknown allergen, missing verified unit conversion, invalid basket math, OAuth mismatch, unverified signing certificate or loss of offline edits.
- Rollback means disable new read paths via flag and restore the previous compatible service version; never downgrade Room destructively or roll back a published immutable recipe in place.
- The signed APK is published only after protected signing, byte-for-byte SHA-256 and certificate verification, physical installed-version upgrade and explicit release approval.

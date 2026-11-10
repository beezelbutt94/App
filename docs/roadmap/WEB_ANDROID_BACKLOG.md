# KoShiYam — independent Web and Android roadmap

**Product boundary:** Web and Android are distinct applications, sharing a versioned backend, account/household identity, menus, stores, inventory, grocery lists and entitlements. Neither client embeds or depends on the other's UI. Web offers broader management and editorial features; Android prioritizes fast offline shopping and cooking.

## Shared contract and sync — P0

- [ ] API versioning, schema compatibility tests and documented web/mobile capabilities.
- [ ] Auth identity and RLS: user, household-member, moderator, support, admin, founder; server-verified permissions and audit events.
- [ ] Revision IDs / optimistic concurrency for menu, recipe swap, pantry and grocery list; offline operation IDs and idempotent replay.
- [ ] Sync status (pending, synced, conflict, offline) with safe conflict UI and no silent overwrites.
- [ ] Centralized ingredient taxonomy, units, store mapping, real-offer vs estimated-price provenance and allergen policy.
- [ ] Contract and integration tests for Web ↔ API ↔ Android; synthetic test accounts only.

## Web — richer full application

### P0 — functional baseline
- [ ] Build public `/app` user routes: Google/email login, password reset, profile, household settings.
- [ ] Desktop weekly calendar (3/7 days), meal editor, recipe replacement, nutritional/allergen warnings, printable grocery list.
- [ ] Budget planning with exact cart math, store comparison and estimated price labels.
- [ ] Founder/admin RBAC console separated from public user routes; moderation and immutable audit log.
- [ ] User data ownership and web security tests; production preview, rollback and accessibility acceptance.

### P1 — management and community
- [ ] Pantry inventory and expiry tracking; leftovers and zero-waste meal suggestions.
- [ ] Advanced recipe search/filter, favorites, cooking history and household member roles.
- [ ] Printable weekly plan and CSV/PDF grocery exports.
- [ ] Store selection by city/branch, offer calendar, price-history charts with provenance.
- [ ] Community forum: posts, comments, reports, moderation queue, rate limits and abuse protections.
- [ ] Admin-managed recipe videos and supermarket flyers with source attribution, expiry and editorial approval.
- [ ] Admin dashboards for price ingestion, mapping coverage, agent errors, queue backlog and controlled manual re-run (permission-gated).

### P2 — optional enhancements
- [ ] Collaborative real-time household planning with explicit conflict resolution.
- [ ] Seasonal menus, recipe collections and batch cooking planner.
- [ ] Accessibility personalization and multilingual content management.
- [ ] Transparency dashboard: savings methodology, confidence and historical comparison.

## Android — lightweight native offline-first app

### P0 — functional baseline
- [ ] Signed APK Google Credential Manager + email sign-in and reset on real devices.
- [ ] Local cached menus, shopping lists, recipes and household settings with resilient reconnect.
- [ ] Fast check/uncheck shopping flow, recipe swap and accurate unit/pack display.
- [ ] Battery/network-friendly background sync with retry and explicit conflict indicators.
- [ ] APK upgrade path, source/signature verification, crash and low-memory QA.

### P1 — mobile conveniences
- [ ] Offline cooking mode with timers and step-by-step instructions.
- [ ] Barcode scan for pantry additions (with user confirmation, never infer allergens blindly).
- [ ] Grocery aisle grouping, optional shopping reminders and store favorites.
- [ ] Household shared shopping checklists and low-connectivity edit indicators.
- [ ] Push notifications only with opt-in and frequency controls.

### P2 — optional enhancements
- [ ] Voice-friendly cooking controls and accessibility refinements.
- [ ] Pantry camera input with manual validation of product, unit and expiry.
- [ ] Lightweight widget for next meal and shopping progress.

## Delivery policy

For each checkbox create an issue with owner, scope (web/android/shared), acceptance criteria, dependency, security/privacy risk, test evidence and release target. No feature is done solely because a PR or CI job passed. Keep production deployment, APK publication, paid scrapes, secrets and billing changes behind explicit owner approval. Launch remains HOLD until the exact signed APK and all critical gates pass.

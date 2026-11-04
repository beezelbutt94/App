# KOSHIQM MASTER PLAN
Status: v0.6 implementation branch; production deployment pending validation.
Repository: beezelbutt94/App
## Baseline verified from repository
- Existing Python TinyFish client: scrapers/koshiyam_scrapers/tinyfish.py
- Existing tables: stores, products, prices, baseline_prices, scraper_runs.
- Existing >80% glitch quarantine: migration 20261027001600_glitch_prices.sql
- Existing Google place ID support: migration 20261028000500_store_places.sql
- Existing scraper restricted role: migration 20261103000400_scraper_role.sql
Do not overwrite these components or assume tests are zero without running them.

## v0.6 — Infrastructure & Data Ingestion
- [x] Audit existing schema and TinyFish integration.
- [x] Add PostGIS migration with geography index and 500 m lookup (pending deployment).
- [x] Add authenticated server-to-server TinyFish result ingestion Edge Function (pending deployment).
- [ ] Run migration on staging and verify EXPLAIN plan and 500 m boundary.
- [ ] Deploy Edge Function to staging, configure secret, test invalid signatures/payloads and idempotency.
- [ ] Reconcile accepted results with product normalization and price-history baselines.
- [ ] Ensure empty scraper result retains existing valid offers and marks data stale.
- [ ] Verify legal/robots/retailer terms and TinyFish run quota, timeouts, retries.
- [ ] Run existing unit/integration tests and smoke tests; promote only after review.

## v0.7 — Deterministic Safety
- [ ] Price using Decimal/NUMERIC, purchase-package rounding and real offer validity, not LLM arithmetic.
- [ ] Allergen safety gate with unknown-ingredient fail-closed and cross-contact disclaimers.
- [ ] Agent contracts and validation for Dietologist, Financist, Logistics, Chef and CMO.
- [ ] Mixed-household preference coverage and per-person safety tests.

## v0.8 — Kotlin Offline
- [ ] Room queue, deterministic reconciliation and idempotency.
- [ ] Maps store mapping with consent, Google data retention requirements.
- [ ] CameraX barcode/pantry verification; no unsupported ownership deductions.

## v0.9 — UX & Edge Cases
- [ ] Scraps engine and leftover/package accounting.
- [ ] Kitchen screen-on mode and expiry notifications.
- [ ] Loyalty badge provenance and expiry rules.

## v1.0 — Release Candidate
- [ ] Stripe billing/refunds per documented policy and consumer law (not automatic refund on every cancellation).
- [ ] Android minimum-version API and verified store links.
- [ ] CI/CD, production RLS audit, observability, load tests and rollback drills.
- [ ] EUR/BGN display and settlement policy with fixed conversion and rounding tests.

## Release gates
Never call production-ready without verified RLS, safety tests, data freshness, ingestion idempotency, budget precision, and deployment rollback.

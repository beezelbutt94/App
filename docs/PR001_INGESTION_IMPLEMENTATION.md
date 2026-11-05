# PR-001 — Immutable ingestion boundary for KoShiYam

## Design (additive; existing production catalog remains untouched)

1. Approved retailer sites -> TinyFish -> deterministic normalized candidates. Untrusted page instructions are not commands.
2. The dedicated Edge intake streams at most 256000 bytes, checks a separate ingest secret, UTF-8, run status and plausible euro amounts; computes original byte SHA-256.
3. The service-role-only SQL RPC stages one transaction: existing tinyfish_ingestion_batches, immutable original body/hash/source, candidate rows, append-only audit.
4. Replay with same run ID and identical bytes is idempotent; changed bytes return conflict.
5. Unknown products, missing source or promotion validity, expired windows and >80% recent-price drops are quarantined.
6. Allergens remain unverified. No pending candidate changes public.products, public.prices, user data or Android menus.
7. AI may propose candidates but never directly publish prices or overrule safety/price/approval gates.

## Runtime boundaries

- Python stage-only runner: scrapers/koshiyam_scrapers/staged_ingestion.py, selected by --sources tinyfish.
- TinyFish staging needs TINYFISH_API_KEY and a distinct TINYFISH_INGEST_SECRET; it does not use DATABASE_URL.
- Edge endpoint: https://vrmcostsvticqtyqycky.supabase.co/functions/v1/tinyfish-ingest.
- Supabase Edge requires TINYFISH_INGEST_SECRET, managed SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
- Official/legacy open-data ingestion retains a separate restricted DATABASE_URL. AI fallback is disabled rather than inserted directly.
- Scheduled PRICE_INGESTION_PROVIDER stays legacy until staging and credentials are verified end to end.

## Tests

- SQL: supabase/tests/pr001_ingestion.sql — atomic staging, hash, idempotency, anomaly/unknown/source quarantine, invalid-price rejection, immutable evidence, RLS and zero canonical writes.
- Python: scrapers/tests/test_pr001_staging.py — provider completions/failures, source/validity, dry-run, receiver auth and DB isolation.
- CI runs the SQL regression on a clean migrated PostgreSQL in GitHub Actions and CircleCI.
- Green CI confirms code/test fixtures, not production Edge deployment, actual live source coverage, or mobile user acceptance.

## Required rollout order

1. Merge only after required checks and code review; review/additively apply migration.
2. Deploy tinyfish-ingest Edge Function, configure separate secrets without logging values.
3. Test a single allowlisted run end to end and verify immutable raw, quarantine and no price publication.
4. Consider enabling the manual TinyFish-only schedule only after approved evidence and role checks.

## Remaining PR-001/next-phase blockers

- Missing full Firecrawl/BrowserAct raw capture adapters, canonical GTIN/pack/category reconciliation and verified allergen evidence.
- No manually approved candidate-to-canonical price promotion or transactional sync_changes delta feed for Android Room yet.
- Source-site permission, retailer coverage, credentials, Edge deployment, and production monitoring require separate verification.
- The previous GitHub Actions runner billing issue may still affect GitHub CI; CircleCI is independent but not a substitute for live testing.
- Rollback: disable TinyFish stage-only provider / Edge endpoint. No existing product IDs, prices or Android sync state are modified by this staging layer.

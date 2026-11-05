# PR-001 — Evidence-first retailer ingestion

## Verified baseline
- Existing KZP and permitted Kaufland HTML sources, `products`, `prices`, `scraper_runs` and >80% price glitch tripwire are retained.
- Existing TinyFish intake Edge Function and `tinyfish_ingestion_batches` are reused, not replaced.
- Four source-registry entries: Kaufland, Lidl, BILLA and METRO. **Website crawling is disabled by default** until permission/robots and source configuration are reviewed. BILLA/METRO may continue through permitted official KZP data without web-agent crawling.

## Trust boundary
1. Restricted scheduled worker obtains completed public TinyFish run output only on allowed sites. It never logs credentials or follows page instructions.
2. `ingestion_staging.envelope` constructs deterministic external codes, captures original extraction and treats missing/malformed validity as **unknown**. Loyalty-only prices with no standard shelf price are rejected.
3. `ingestion_staging.send` posts over HTTPS to the project's `tinyfish-ingest` Supabase Edge Function using **`x-ingest-secret`**, separate from provider API key and service-role key.
4. The Edge Function enforces auth, 256 KB streaming cap, accepted chain and source origin, finite 5–500 € two-decimal shelf prices, duplicate external codes, ISO validity. It calls `pr001_stage_tinyfish_run` with service-role credentials available ONLY in Edge runtime.
5. An atomic Postgres intake records the canonical hash, immutable per-item raw evidence, validity, integer euro cents and review queue. Same run+same payload returns an idempotent 200; reused run+different payload returns 409. Empty runs retain all trusted offers.
6. The database quarantines unreviewed sources, missing/expired/unverifiable promotion dates, and a price drop **greater than 80%** compared to at least three independent, non-quarantined historical observations over 30 days.
7. **No TinyFish/AI observation is inserted into `products`, `prices` or `ingestion_sync_outbox` by this release.** User-facing prices continue to come from existing verified ingestion and baselines. Allergy state remains `unverified`; never infer safe from absent evidence.

## Rollout
1. On isolated DB run all migrations, then `supabase/tests/pr001_ingestion.sql`; run `cd scrapers && pytest -q`, `ruff check`.
2. Apply new additive migration `20261105020000_pr001_evidence_staging.sql` to approved Supabase target only after CI passes. Confirm grants/RLS and no direct public access.
3. Deploy `tinyfish-ingest` with `verify_jwt=false` because it authenticates via **separate 32+ character server-to-server header secret**. The secret must be configured in the Edge runtime; verify unauthorized requests are rejected before any staging.
4. Configure repository Actions **secret** `TINYFISH_INGEST_SECRET` and Actions **variable** `TINYFISH_INGEST_URL` set to the official `https://<project-ref>.supabase.co/functions/v1/tinyfish-ingest`. Provision `TINYFISH_API_KEY` separately and a restricted scraper-role `DATABASE_URL`. Do **not** paste any secrets into commits, logs or chat.
5. Review official retailer permission/robots/terms for individual sources. Only then may an authorized operator change `retailer_ingestion_sources.crawling_enabled` and `permission_reviewed_at`.
6. Run a bounded `workflow_dispatch` with `dry_run=true` first (provider usage may still incur costs). On explicit acceptance, manually select `tinyfish` with `dry_run=false` and inspect inbox, review queue and error logs. Do not change the existing scheduled default provider `legacy` until all gates pass.
7. Compare exact `public.prices` row counts and per-chain `price_freshness` before/after staging. They must remain unchanged by AI staging.

## Independent acceptance criteria
- Exact source commit passes clean-schema database migration, staging replay/80%-drop/inbox/RLS tests, Python mock HTTP, no direct TinyFish price write and all established scraper tests.
- 401 invalid secret, 413 oversized body, 422 malformed/run-state/invalid origin, 409 conflicting replay, 200 same replay, 202 new accepted batch; no credentials leaked.
- Disabled BILLA/METRO AI crawling; the existing KZP path is preserved.
- No automatic human-review approval, price promotion, product allergen verification, Firecrawl/BrowserAct adapters, product evidence promotion, offline Room outbox consumption or source-law compliance are claimed complete. Implement each as a later, separately verified change.

## Recovery
The migration only adds tables/columns/functions and creates no new price writes. Roll back the Edge release or keep `PRICE_INGESTION_PROVIDER=legacy` on malfunction. Do not delete immutable evidence without explicit incident/audit approval.

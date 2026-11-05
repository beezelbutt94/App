# KoShiYam FinOps — Cascade & Cache (guarded implementation)

**Status (5 November 2026): implementation PR, not activated.** This is a bounded, optional
ingestion cost-control path. The live KZP/open-data nightly price pipeline remains
unchanged; this PR does **not** certify any price or publish a new Android/web release.

## What actually exists now

- `scrapers/koshiyam_scrapers/promotion_hash.py` — existing canonical SHA-256
  key scoped to retailer, source URL, language and parser version; parser version
  was bumped to `promo-parse-v2` because the validated shape changed.
- `promotion_parse_cache` — **already deployed** in Supabase, private by RLS;
  no second cache table was added.
- `scrapers/koshiyam_scrapers/promotion_cache_db.py` — one bounded query per
  ≤200 hashes and **one SQL JSONB bulk INSERT** per ≤200 new parse shapes.
  No direct `products`/`prices` writes.
- `scrapers/koshiyam_scrapers/cascade_cache.py` — accepts independent, full
  retailer promotion cards; validates all parsed values; checks hash cache first;
  sends *only misses* to batches of ≤20 via injected cheap parser; escalates
  **only the failed items** to premium parser; sends remaining failures to an
  injected manual-review writer. No silent acceptance of wrong maths, units,
  currency or dates. Provider adapters and a durable review writer are required
  before these hooks can be used for a paid run.
- `backend/src/finops/promoDelta.ts` — conditional HEAD with redirects blocked,
  approved retailer hosts, strict failure semantics, and weekly reconciliation
  when ETags remain stable or do not exist.
- `backend/src/finops/promoCron.ts` via existing `backend/api/cron/normalize.ts` — Vercel Cron handler with CRON_SECRET,
  `PROMO_DELTA_ENABLED=1` gate, and a bounded Supabase queue. It only queues
  capture intent; it **never** runs Firecrawl or AI in the request.
- `supabase/migrations/20261105090000_promo_delta_queue.sql` — RLS-isolated,
  admin-only `promo_delta_sources` and `promo_capture_jobs`. No active sources
  are seeded, no prices are changed and no new privileges for normal users.
- Regression tests for hash dedup, schema/version separation, 500/400/100
  simulation, per-item fallback, cap/failure paths, DB batching, host SSRF
  rejection, 304, HEAD errors and weekly reconciliation.

## Architecture after the remaining adapters are accepted

```
Vercel Cron (cheap authenticated GET, daily; no paid scraping)
  -> HEAD of *operator-approved* public feed URL (robots/terms verified)
  -> compare ETag / Last-Modified; scheduled weekly reconciliation
  -> atomic, unique queued capture intent in Supabase
  -> durable external worker claims queued job with a lease
  -> Firecrawl async startBatchScrape (does NOT wait on Vercel)
  -> authenticated provider webhook, provider job-id verification,
     immutable raw response + source URL + observation timestamp
  -> deterministic source-card segmentation; skip malformed captures
  -> promotion_parse_cache SHA-256 hits reuse *parse shape* only
  -> misses in cheap model batches of <=20 with strict schema
  -> invalid/missing records only -> premium model, one by one
  -> failure -> manual_review and admin workflow
  -> current TinyFish staging/quarantine & human approval
  -> canonical products/prices only after existing integrity rules
```

**Not yet implemented / not enabled:** vetted retailer feed URLs, Firecrawl
async submitter and verified webhook, deterministic complete-card extractor,
real cheap/premium model adapters and schema validation at the provider boundary,
manual-review writer, queue lease/retry/dead-letter mechanism, dashboard metrics,
idempotent human approval, live end-to-end tests and billing caps. Without these
pieces **no cost reduction is claimed in production**. The old TinyFish weekly
agent will continue to incur charges until the new route is safely integrated.

## Why not copy the supplied snippet

- `crypto.subtle.digest()` returns a Promise and cannot be treated as a hash
  string without `await`; Node `createHash` is synchronous.
- A whole HTML page/weekly leaflet hash is too broad. Only complete,
  independently extracted individual promotion cards are cacheable.
- A price, its crossed-out comparator, currency, pack and validity dates must
  be retained in the hash. A "recycled" promotion with a *different* price is a
  miss, not a safe reuse.
- The key includes `parser_version`, so a schema or model policy revision
  invalidates unsafe old parses.
- A HEAD-only check is a **hint**. Some retailers do not serve trustworthy
  ETags or have JS-rendered pages; weekly reconciliation is mandatory. A
  HEAD 403, 429, redirect or network failure never authorizes a paid crawl.
- An actual catalogue price still needs source evidence and a fresh validity
  window, and `discounted_price_eur <= original_price_eur` is necessary but
  insufficient to prove accuracy. Loyalty prices are distinct and cannot
  be counted for households without membership.
- Aisle *category* does not prove the layout of a physical store. Never infer
  precise store routes from generic labels.
- Do not hardcode model IDs/prices. Verify current availability, billing,
  supported JSON/schema capabilities, token usage and quota before choosing
  cheap and premium adapters. The backend already uses Zod + Anthropic
  structured output; adding an AI SDK dependency requires a lockfile update
  and regression tests. `generateObject` is deprecated in AI SDK 6: prefer
  `generateText` with structured `Output` for that later adapter.

## Rollout gates

1. Review the migration, apply to a **test** Supabase project, prove that
   `anon`/`authenticated` cannot see either queue or cache, check DB advisors.
   The CLI was unavailable in the isolated authoring environment; confirm
   migration naming and replay with `supabase migration list` before merge.
2. Approve each exact retailer promotional JSON/sitemap URL. Test robots/terms,
   HEAD/GET behavior, response freshness, redirect behavior and headers.
   Insert sources with `enabled=false`; only then manually enable an approved source.
3. Deploy the async Firecrawl submitter, verify webhook authentication,
   provider payload size, idempotency and queue leases. Never send privileged
   database keys in webhook payloads.
4. Attach the real card extractor, cache DB and model adapters; add monetary
   **per-run and daily hard ceilings**, retries, circuit breaker and replay tests.
5. Revalidate current validity/price evidence on *every* hit. Stage only in
   TinyFish quarantine; verify no change to public `prices`/allergen assertions.
6. Prove fresh 500-card sample and repeated sample; measure actual
   `hit_rate`, `cheap_calls`, `premium_calls`, `manual_review`,
   bytes, HTTP usage, tokens and provider-reported costs. The 80% saving is
   only a controlled unit-test scenario, **not** a measured production claim.
7. Activate `PROMO_DELTA_ENABLED=1` in the protected production environment
   only after all other gates are accepted. Disable it for rollback; keep the
   existing official-feed ingestion and stale-price fallback running.

## Vercel schedule

The additional Cron schedule reuses `/api/cron/normalize?job=promo-delta` and is `10 2 * * *` (UTC). It performs **only** HEADs
and database enqueues, subject to Vercel function billing. The daily cadence
allows off-cycle changes; Monday/Thursday are heuristics, not guaranteed retailer
release times. Vercel Hobby supports at most daily precision, while Pro can run
more frequently. Cron runs only on production deployments; preview deployment
does not activate it. Its existing secured endpoint returns `status: disabled` unless the
explicit feature flag is set.

**Never** turn off the existing canonical price feed or release a signed APK
merely because this queue and its isolated tests compile.

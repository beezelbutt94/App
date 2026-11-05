# KoShiYam: promotion parsing cost-control and image delivery

## What is implemented

`promotion_hash.py` defines stable SHA-256 keys for fully captured **public promotion text**, scoped by retailer, exact source URL, language, and parser revision. The database cache holds previously parsed *structures*, not a replacement for verified prices. Input prices, validity dates, package quantities and names remain in the hash: changed promotions must be reparsed.

## Required pre-LLM ingestion path

1. A robots-compliant, terms-authorized, deterministic public document extractor obtains complete promotion cards **without** invoking a paid TinyFish LLM.
2. Split into individually attributable cards, preserve retailer URL and observed timestamp; do not use a whole homepage as evidence of unchanged flyer contents.
3. Normalize whitespace, hash each card and query `promotion_parse_cache` in batches under service-role access. Count hits/misses per source.
4. Cache hits reuse *parse shape* only. Each observation still needs fresh evidence for amounts, stock claims and valid_from/valid_until. Reject unverified dates and ambiguous measurements.
5. Deduplicate misses and parse them in bounded 50-card batches. Persist parse outputs with parser version and immutable source attribution. Never auto-publish LLM output into `products` / `prices`; use the existing TinyFish staging and approval boundary.
6. If the deterministic extractor cannot produce reliable complete cards, **do not assert a cache hit**. Fall back to the existing TinyFish evidence-only run or skip the source. The current `staged_ingestion.py` still uses the paid TinyFish page agent; this change supplies the cache contract but does **not yet save those token costs**.
7. Expose telemetry `card_count`, `hit_count`, `miss_count`, `llm_calls`, `tokens`, `estimated_cost_eur`, `parser_version`, `extractor_version`, `source_errors`. Maintain kill switch / daily cost budget before running bulk jobs.

## Bulgarian measurements

Never use `1 кофичка = 400 g` globally. A particular yogurt may be 360 g, 370 g, 400 g, 500 g or 1 kg. Conversion requires a source-backed product SKU, reference base unit, observation date and ingredient applicability. A `връзка` parsley/dill or `буца` sirene can vary: present a range/manual choice until verified packaging exists. Nutrition macros use the converted ingredient mass; display the original phrase alongside.

## Aisle mapping

Default offline display order: produce → bakery → meat → fish → dairy → eggs → frozen → dry goods → pantry. The physical aisle coordinates / walk order can only be asserted if an identified store actually publishes or an admin verifies them. Never infer an exact Kaufland/METRO floorplan from standard categories.

## Promotions and Room TTL

Only the optional Room `promo_cache` is purged by the daily offline worker after its `validUntil` day. Do **not** delete saved meal plans, shopping-list rows, offline ticks, food-safety reminders or images still referenced by the saved menu. Local cache image files need a separate reference-counted cleanup when a managed image cache is implemented. Treat promotion dates separately from food use-by dates.

## Cloudflare and Coil: deployment gate

Recommended delivery: authorized source image → verified ingestion/storage → stable media identifier and permitted origin → Cloudflare Images / Image Transformations `width=320,quality=70,format=webp` (or `format=auto` for browsers) → Android Coil with disk cache under a size cap. Use an allowlist of image sources and verify licensing, robots rules, HTTP cache behavior, content type, byte limits, and image rights. Prefer an owned image origin, not arbitrary remote user URLs or query-controlled resizing targets.

Before enabling, confirm Cloudflare zone, Images subscription/transform permission, and deployed origin; no zone or billing changes are authorized by this PR. Add Coil and Wi-Fi-only WorkManager prefetch after actual promo image URLs are introduced. Cache eviction should be bounded by max bytes, age and shared references; offline fallback is a neutral placeholder.

## Acceptance gates

- Proven repeat promotion: hash hit bypasses paid parsing **before** provider invocation.
- Changed price/date/package: hash miss and new evidence review.
- No product/category collisions between distinct chains.
- An expired promo disappears from optional promo browsing but grocery list remains offline.
- No guessed mass for colloquial units or invented physical aisles.
- Cold and warm image loads measured on cellular/Wi-Fi, offline rendering after cache preload, storage stays bounded.

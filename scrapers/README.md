# КоШиЯм price ingestion

Python 3.11+ pipeline that keeps the `stores`, `products` and `prices` tables fresh.

| Source | Chains | How | Granularity |
|---|---|---|---|
| [KZP "Колко струва" open data](https://kolkostruva.bg/opendata) | Lidl, METRO (and Kaufland/BILLA if they start reporting) | Official daily ZIP of CSVs | Per store, per day |
| kaufland.bg offers page | Kaufland | HTML parsing (Playwright fallback) | Chain-wide, per offer week |
| BILLA weekly price list | BILLA | HTML parsing — **disabled until BILLA grants permission** (its robots.txt disallows crawlers) | Chain-wide, Thu–Wed |

Steps per run (`python -m koshiyam_scrapers.run`):

1. Download each source independently; one failing source never blocks the others.
2. Map every product name to a canonical `ingredient_id` (`matcher.py`), parse the pack size
   into base units (`normalize.py`) and grade quality (imitation dairy, vegetable fats,
   mechanically separated meat → `is_low_quality`).
3. Reject rule-mapped products whose price per kg/l/pc is >3× away from the ingredient median
   (catches mis-parsed sizes). Unmapped/unsized products wait for the AI data structurer
   (`backend` → `/api/cron/normalize`).
4. Bulk-load stores, products and prices; record a `scraper_runs` row with `ok`, `degraded`
   or `failed`.
5. Put stores without coordinates on the map, refresh `baseline_prices` from the last 30 days and
   prune prices older than 60 days. First OpenStreetMap (`osm.py`): one Overpass query returns every
   shop of our chains in Bulgaria (by `brand:wikidata`, or the chain's name as a whole word); shops
   without a street tag that could still place a store get one Nominatim reverse lookup each
   (`OSM_REVERSE_PER_RUN`, 1 req/s). A shop places a store only when the pairing is unique both ways:
   same chain and street and house number near the store's city; same tagged street in the same city
   when one side has no number; or the chain's last unplaced store and last free shop in a city, and
   only when OpenStreetMap has exactly as many of the chain's shops there as we have stores. Shops that
   match nothing are never added as stores (a store needs KZP prices). Next, once a week (Sunday, or
   `BROSHURA_WEEKDAY`; `BROSHURA_STORES=always` every run, `0` never), Broshura.bg store pages
   (`broshura.py`): their schema.org `Store` markup gives each store's address and map point. Only chains
   with stores still missing a point are read, one page every 2 seconds; robots.txt allows these pages.
   They go through the same matching rules as OpenStreetMap shops and are saved with
   `location_source = 'broshura'`. Then, with
   `GOOGLE_MAPS_API_KEY`, each remaining store is looked up with the
   Google Places API (New) Text Search ("<chain> <street>, <city>"); a hit counts only when the place
   name is the chain (Latin or Cyrillic), it is a grocery shop, it is in the store's city and it is
   not closed for good. Otherwise, and without a key, OpenStreetMap Nominatim (1 req/s) is used.

**Google Places and its terms.** Only the official API is used; Maps pages are never scraped. Google
lets us keep a place ID indefinitely but cache its coordinates for at most 30 days, so each point
records `location_source` and `located_at`: Google points are refreshed after 25 days (a Place
Details call asking for the location only), places that are gone or closed are dropped, and any
Google point older than 30 days is cleared, with or without a key. Setup: a Google Cloud project with
billing, "Places API (New)" enabled, an API key restricted to that API, stored as the
`GOOGLE_MAPS_API_KEY` repository secret. Placing the ~560 stores without a point takes one Text Search
each (one-off); keeping them takes one Place Details call per store per 25 days.

**Fallback:** if a chain has no `ok` run in the last 48 h, the planner prices it with
`baseline_prices` and marks the plan as "estimated prices" in the app.

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e '.[dev]'
pytest
python -m koshiyam_scrapers.run --dry-run        # parse + map without writing
DATABASE_URL=... python -m koshiyam_scrapers.run # full run
```

Deployment: the `Nightly prices` GitHub Actions workflow (needs the `DATABASE_URL` secret) or a Railway
service from this folder; both run at 00:00 UTC, which is 02:00 in Sofia in winter.
This is a batch job, not a web app: a Vercel project pointed at this folder has nothing to serve, so
`vercel.json` turns off its Git deployments.
Termux works for local runs too (`pkg install python libxml2 libxslt && pip install -e .`).

Changing the ingredient dictionary: edit `koshiyam_scrapers/catalog_data.py`, then regenerate the
seed migration with `python tools/gen_seed_sql.py > ../supabase/migrations/20261027000300_seed_catalog.sql`.

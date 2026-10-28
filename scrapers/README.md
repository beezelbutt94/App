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
5. Geocode new stores (OpenStreetMap Nominatim, 1 req/s), refresh `baseline_prices` from the
   last 30 days and prune prices older than 60 days.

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

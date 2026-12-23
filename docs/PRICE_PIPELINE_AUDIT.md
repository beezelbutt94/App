# Price pipeline and freshness audit (3 November 2026)

> **Status on 21 December 2026: switched off.** КоШиЯм only makes menus and recipes; it no longer shows or uses
> prices, shops, brochures or budgets. Price and brochure collection has no schedule and no push trigger
> (`scrapers.yml`, `kzp-prices.yml`, `brochures.yml`, `scrapers/railway.json`); a run happens only when a person
> starts one by hand. The code and the collected data stay. What follows describes the pipeline as it was built.

Scope: how prices get from the retailers into a menu, which secrets and settings that path depends on, and how
stale data reaches the user.

Evidence used:
- the GitHub Actions run history of `Nightly prices`;
- the production `scraper_runs` and `prices` tables;
- the code.

Secret values were not read. A secret is called "set" only where a run proves it.

## 1. Dependency chain

```
GitHub Actions "Nightly prices" (cron 00:00 UTC; GitHub started the 3 Nov run at 06:21 UTC)
  │ secrets: DATABASE_URL (required) · TINYFISH_API_KEY (optional) · GOOGLE_MAPS_API_KEY (optional)
  │ variable: DATABASE_HOST_OVERRIDE (optional, defaults to the Supabase session pooler host)
  ▼
python -m koshiyam_scrapers.run --sources kzp,kaufland,billa
  1. KZP "Колко струва" archive: Lidl, METRO, BILLA, Fantastico, T Market, CBA, Minimart, Patsoni, Kome
  2. Kaufland offers and store finder; BILLA store list (BILLA prices are gated by BILLA_SCRAPE_PERMITTED)
  3. TinyFish weekly deals on Mondays and Thursdays (TINYFISH_DEALS_DAYS="0,3"), plus a fallback for a chain whose own scraper failed
  4. Store locations, glitch-price quarantine, refresh_baseline_prices(30), pruning
  ▼
Supabase: prices (valid_from/valid_to) · scraper_runs (status per source and chain) · baseline_prices
  ▼
API (Vercel): backend/src/planner/data.ts loadOffers()
  - current_offers_v2: valid today, published in the last 14 days, not quarantined
  - chain_data_fresh(chain, 48 h) for each chosen chain
  - a stale chain's gaps are priced from its own baseline; the menu stores estimated_price_chains and the app shows an "approximate prices" banner
  - withEstimates(): an ingredient no chosen store prices gets the national median (or a reference price), labelled "(ориентировъчна цена)" on its line
  ▼
Menu generation (library planner, or the AI path) → grocery_items
```

A second, parallel dependency is product mapping. Each product is matched to an ingredient by rules in the
scraper, and by the AI normaliser in the Vercel cron `/api/cron/normalize` (03:15 UTC, `backend/vercel.json`).
The normaliser needs **ANTHROPIC_API_KEY with credit**. Without credit, 11,934 of 15,816 products (75%) stay
unmapped, so fewer ingredients have a real price.

## 2. Settings and the code that reads them

| Setting | Where it is set | Read by | Without it |
|---|---|---|---|
| `DATABASE_URL` | GitHub secret ([scrapers.yml](../.github/workflows/scrapers.yml)) | [run.py](../scrapers/koshiyam_scrapers/run.py) `run()` | The "Check configuration" step fails the job; nothing is ingested. |
| `DATABASE_HOST_OVERRIDE` | GitHub variable (defaults to `aws-1-eu-central-1.pooler.supabase.com`) | `run()` → `Database(host=…)` | The host from the DSN is used. |
| `TINYFISH_API_KEY` | GitHub secret. (On 3 November there was also a fallback to Supabase Vault `koshiyam_tinyfish_api_key`; the price job role lost that right on 4 November, `20261104152337_isolate_scraper_provider_credentials.sql`, and the unused fallback code was removed on 12 December.) | [tinyfish.py](../scrapers/koshiyam_scrapers/tinyfish.py) `api_key()`, `run.py ingest_deals()` | Weekly deals and the Kaufland fallback are skipped (a warning, not an error). |
| `GOOGLE_MAPS_API_KEY` | GitHub secret | `run.py locate_stores()` | Stores are placed with OpenStreetMap. |
| `TINYFISH_DEALS_DAYS`, `GEOCODE_*`, `GOOGLE_PLACES_MAX_PER_RUN`, `SCRAPER_SOURCES`, `SCRAPER_PROXY_URL`, `BILLA_SCRAPE_PERMITTED` | Workflow `env` or defaults | `run.py`, `http.py`, `sources/billa.py` | The defaults apply. |
| `ANTHROPIC_API_KEY` | Vercel (koshiyam-api), sensitive | `/api/cron/normalize` | Products are mapped by rules only (about 25%). |
| `TINYFISH_API_KEY` | Vercel (koshiyam-api), sensitive | `backend/src/onlineSearch.ts` (the in-app "check online") | That feature is off. It is not on the nightly price path. |

**Alternative runner:** [scrapers/railway.json](../scrapers/railway.json) runs the same sources on Railway (the
[Dockerfile](../scrapers/Dockerfile) sets `SCRAPER_SOURCES=kzp,kaufland,billa`, the "legacy" default). Only one of
the two should be scheduled.

**Not on the price path:** [maintenance.yml](../.github/workflows/maintenance.yml) uses
`ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `MAINTENANCE_GH_TOKEN`; [ci.yml](../.github/workflows/ci.yml)
uses the APK signing secrets.

## 3. What GitHub and the database confirm

**`Nightly prices` runs** (all on `main`):

| Run | Started (UTC) | Trigger | Result | Evidence |
|---|---|---|---|---|
| [#9](https://github.com/beezelbutt94/App/actions/runs/41589357913) | 3 Nov 06:21 | schedule | **success** (16 min) | Config check passed; "baseline prices refreshed: 333" |
| [#8](https://github.com/beezelbutt94/App/actions/runs/41533018656) | 2 Nov 21:57 | manual | failure (46 min) | Config check passed; the run step exited non-zero. `scraper_runs` records TinyFish CBA "returned no usable offers" at 21:58. |
| [#7](https://github.com/beezelbutt94/App/actions/runs/41395469583) | 2 Nov 05:41 | schedule | failure | Config check passed; the run step failed after about 1 s, before any download. |
| #1–#6 | 29 Oct – 1 Nov | schedule or manual | failure | Each run took ≤ 20 s; the individual causes were not inspected. |

**Conclusions from the runs:**
- `DATABASE_URL` is set and works: run #9 wrote prices.
- **There has been one successful run so far.** Whether consecutive nightly runs succeed is not yet proven.
- A TinyFish key is available: Vault holds `koshiyam_tinyfish_api_key`, and TinyFish runs on 2 Nov were `ok` for Lidl (11 offers) and T Market (16). Whether the GitHub secret itself is set is not visible.

**`scraper_runs` (latest per chain):**
- Every chain finished `ok` on 3 Nov between 06:22 and 06:23 UTC, for example:
  - BILLA: 42,011 rows;
  - Kaufland: 31,360 (KZP) + 29 (scraper);
  - METRO: 2,862.
- `chain_data_fresh(…, 48)` is true for all 10 chains.
- Latest `valid_to`:
  - KZP chains: **4 Nov**;
  - Kaufland: 8 Nov;
  - T Market: 9 Nov;
  - Lidl: 22 Nov.

## 4. How stale prices reach a menu, and gaps found

| # | Gap | Effect | Status |
|---|---|---|---|
| G1 | Freshness is judged from `scraper_runs` (48 h), but KZP prices are valid for about one day. | After one failed night, a KZP chain counted as "fresh" for up to a day while it had no current prices: no "approximate prices" banner, and its gaps were not priced from its own baseline. | **Fixed:** `staleChainsOf()` also marks a chain stale when none of its prices is valid that day (`backend/src/planner/data.ts`). |
| G2 | Ingredients the chosen stores do not price (METRO's KZP feed has no fresh tomatoes or peppers) ruled out every recipe using them. | Only 7 of 29 breakfasts and 15 of 60 lunches were possible with METRO, so menus repeated egg-and-potato dishes. | **Fixed:** `withEstimates()` lists them at the national median, labelled "approximate price". The menu note names them. |
| G3 | The job failed (red) whenever an optional weekly TinyFish deals page returned nothing, even with every chain's own prices ingested. | A red job did not mean stale prices. | **Fixed:** only a failed fallback for a chain whose own scraper failed now fails the job (`run.py ingest_deals`). |
| G4 | The AI normaliser has no credit. | 75% of products are unmapped. | **Owner:** add Anthropic credit. |
| G5 | GitHub delays scheduled runs (00:00 UTC ran at 06:21). | Harmless today: KZP prices are valid until the next day. | Monitor. |

## 5. Actions

**Owner (configuration, not code):**
1. Watch the next two `Nightly prices` runs. The pipeline is proven only after consecutive green runs; until then, treat fresh prices as unconfirmed for launch.
2. Add Anthropic API credit, so the `/api/cron/normalize` cron maps the 11,934 unmapped products.
3. Optional:
   - set the `TINYFISH_API_KEY` GitHub secret (the Vault fallback already works);
   - set `GOOGLE_MAPS_API_KEY` for better store pins.
4. Keep only one runner scheduled: GitHub Actions or Railway.

**Code (done in this change):**
- G1: chains without current prices count as stale.
- G2: approximate prices for ingredients with no price in the chosen stores.
- G3: optional deals failures no longer fail the job.
- Tests: `backend/test/offers.test.ts` and `scrapers/tests/test_shield.py`.

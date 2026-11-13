# КоШиЯм

> **Start here:** [`docs/PLATFORM_PLAN.md`](docs/PLATFORM_PLAN.md) — verified current state, end-to-end architecture, rules for agents and the ordered build plan.

**Smart weekly menus and grocery lists from the current offers of Lidl, Kaufland, BILLA, METRO, T Market, Fantastico, CBA and other chains —
for your budget, your household and your allergies.** Android app in Bulgarian and English.

```
android/    Kotlin + Jetpack Compose app (Supabase Auth: e-mail & Google, Room offline cache,
            WorkManager reminders, osmdroid map, Stripe Checkout, BG/EN)
backend/    Vercel serverless API at api.koshiyam.app (TypeScript): AI meal planning,
            Stripe Checkout/portal/cancel, GDPR account deletion, maintenance-agent scripts
web/        Next.js site: koshiyam.app (landing + legal documents, BG/EN) and
            admin.koshiyam.app (MRR, scraper health, AI cost per user, error log)
scrapers/   Python price ingestion for Railway: KZP "Колко струва" open data (Lidl, METRO,
            BILLA, Fantastico, T Market, CBA, Minimart, Patsoni, Kome — per store), Kaufland
            offers + store finder, BILLA store locations
supabase/   Postgres schema, row level security, seed catalogue (68 ingredients, EU-14 allergens),
            Edge Function `stripe-webhook` (subscription sync + automatic 48-hour refunds)
.github/    CI for every component; daily/weekly maintenance agent (Claude opens fix PRs)
docs/       Setup and launch guide
```

## How a plan is made

1. **Prices**: the scrapers load per-store prices daily; products are mapped to a universal
   `ingredient_id` with a price per kg / l / piece; imitation and low-quality products are flagged.
   A chain with stale data falls back to 30-day baseline prices ("estimated prices" in the app).
2. **Feasibility**: impossible budgets are rejected instantly with the minimum that works and the
   number of days the budget does cover.
3. **AI chain** (Claude): *Nutrition & Safety* (may only remove ingredients) → *Chef* (menu from the
   allowed, priced ingredients). *Data Structurer* runs daily on products the rules can't map.
4. **Deterministic safety net**: every recipe's ingredients *and text* are checked against the
   declared allergens and diet; any hit rejects the plan and it is regenerated.
5. **Grocery maths**: pack rounding, cheapest offer across your stores, promotions, weekly shopping
   trips, perishables front-loaded into the first 24–48 h with "cook by" warnings, and a full,
   transparent cost breakdown (`packs × price = cost`, savings per item).

## Billing and the 48-hour guarantee

Stripe webhooks go to the Supabase Edge Function `stripe-webhook`, which is idempotent (every event
id is recorded once). When a subscription is cancelled within 48 hours of its first payment, the
function refunds that payment in full and ends Premium immediately; later cancellations keep access
until the end of the paid period. The app shows which case applies before the user confirms.

## Status

| Part | State |
|---|---|
| Supabase project `koshiyam` (Frankfurt) | Created; all migrations applied; catalogue seeded; `stripe-webhook` deployed (waits for Stripe secrets) |
| Backend | Type-checks; 33 tests (safety net, grocery maths incl. quality upgrades, webhook + refund window, observability, maintenance scripts) |
| Web | Builds; landing, legal pages and admin dashboard; 6 tests (host routing, legal links, error grouping) |
| Scrapers | 57 tests; verified end-to-end against a real Postgres with live KZP + Kaufland data |
| Android | Debug and minified release builds; 8 unit tests |
| Maintenance agent | Workflow ready; needs the GitHub secrets in `docs/SETUP.md` step 7 |
| Legal | Terms v1.1 (your clauses merged), EULA, Privacy (GDPR), Refund (48 h + 14-day withdrawal), Health & allergy disclaimer — BG + EN, **need company details and a lawyer's review** |

**Next steps (accounts, keys and DNS only you can create):** see [`docs/SETUP.md`](docs/SETUP.md).

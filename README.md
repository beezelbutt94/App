# КоШиЯм

**Smart weekly menus and grocery lists from the current offers of Lidl, Kaufland, BILLA and METRO —
for your budget, your household and your allergies.** Android app in Bulgarian and English.

```
android/    Kotlin + Jetpack Compose app (Supabase Auth: e-mail & Google, Room offline cache,
            WorkManager reminders, osmdroid map, Stripe Checkout, BG/EN)
backend/    Vercel serverless API (TypeScript): AI meal planning, Stripe billing & webhooks,
            GDPR account deletion, legal pages (backend/legal/{bg,en})
scrapers/   Python price ingestion for Railway: KZP "Колко струва" open data (Lidl, METRO,
            per store), Kaufland offers + store finder, BILLA (disabled until permitted)
supabase/   Postgres schema, row level security, seed catalogue (68 ingredients, EU-14 allergens)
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

## Status

| Part | State |
|---|---|
| Supabase project `koshiyam` (Frankfurt) | Created; all migrations applied; catalogue seeded |
| Backend | Builds, 20 tests (safety net, grocery maths, feasibility, webhook idempotency) |
| Scrapers | 56 tests; verified end-to-end against a real Postgres with live KZP + Kaufland data |
| Android | Debug and minified release APKs build; 7 unit tests |
| Legal | Terms, EULA, Privacy (GDPR), Refund (48 h + 14-day withdrawal), Health & allergy disclaimer — BG + EN, **need company details and a lawyer's review** |

**Next steps (accounts and keys only you can create):** see [`docs/SETUP.md`](docs/SETUP.md).

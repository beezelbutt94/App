# КоШиЯм

> **Start here:** [`docs/PLATFORM_PLAN.md`](docs/PLATFORM_PLAN.md) — verified current state, end-to-end architecture, rules for agents and the ordered build plan.

**Weekly menus and recipes made for your household: who eats, how many days and meals, your diet, your
allergies, what you avoid and what you like.** Website in Bulgarian and English, with an Android companion app.

Since 21 December 2026 КоШиЯм only makes menus and recipes. It does not show, compare or use prices, shops,
brochures, loyalty cards or a budget. The shopping list is a plain list of the recipes' ingredients with amounts.

```
web/        Next.js site: koshiyam.app (landing, help, blog, legal documents, the signed-in menu app, BG/EN)
            and admin.koshiyam.app (founder dashboard: MRR, AI cost per user, errors, tickets,
            service status)
backend/    Vercel serverless API at api.koshiyam.app (TypeScript): menu planning and meal swaps,
            billing portal and cancellation, GDPR account deletion, blog and maintenance-agent scripts
supabase/   Postgres schema, row level security, seed catalogue (ingredients, EU-14 allergens),
            Edge Functions `stripe-webhook` and `tinyfish-ingest`
android/    Kotlin + Jetpack Compose app (Supabase Auth, Room offline cache, WorkManager reminders, BG/EN).
            The published version 1.4.0 still has the former budget, shop and price screens; the service
            ignores what they send, and new menus carry no prices (that app shows 0,00 €). The app's own
            update is a later step.
scrapers/   Python price ingestion (KZP open data, Kaufland, BILLA). Switched off: nothing starts it by
            itself any more. The code and the collected data stay.
.github/    CI for every component; daily maintenance agent (opens fix pull requests for review)
docs/       Setup and launch guides, the launch readiness report and the launch checklist
```

## How a menu is made

1. **What the household wants**: adults and children with their ages, days and meals per day, the goal and style
   of the menu, the diet (also for members who eat differently), allergies, excluded foods and favourite foods.
2. **Allowed ingredients**: code, not an AI model, decides which ingredients this household may use at all.
3. **Recipe library first**: the menu is planned from reviewed recipes. An AI model is used only when the library
   cannot cover the household (`PLANNER=auto`), and it never decides safety.
4. **Deterministic safety net**: every recipe's ingredients *and text* are checked against the declared allergens
   and diet, and the baby and toddler rules are applied; a plan that fails any check is not saved.
5. **Ingredient list**: the amounts of each ingredient across the week's recipes, for the household's portions.
   No products, packs, shops or prices.
6. **Swap**: one meal can be replaced (too difficult, or not to the household's taste) without changing the rest
   of the week; the list follows.

Households with a declared allergy or a gluten-free member are not served a menu at the moment
(`backend/src/planner/allergyHold.ts`); the site says so. Changing that is the owner's decision.

## Billing

Menus and meal swaps are free for everyone and checkout is disabled (`/api/billing/checkout` answers 410).
Stripe webhooks still go to the Supabase Edge Function `stripe-webhook`, which is idempotent (every event id is
recorded once) and keeps the 48-hour refund rule for subscriptions that exist.

## Status

The controlling documents are [`docs/LAUNCH_CHECKLIST.md`](docs/LAUNCH_CHECKLIST.md) (what must be true before the
public launch) and [`docs/LAUNCH_READINESS_2026-12-12.md`](docs/LAUNCH_READINESS_2026-12-12.md) (what was audited,
fixed and verified, and what only the owner can do). CI on every push runs the type checks, tests and builds of
the API, the website, the scrapers, the database migrations and the Android app.

**Next steps (accounts, keys and DNS only you can create):** see [`docs/SETUP.md`](docs/SETUP.md).

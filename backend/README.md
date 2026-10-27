# КоШиЯм backend (Vercel)

TypeScript serverless functions (Web-standard `Request`/`Response` handlers), deployed to Vercel
in the Frankfurt region next to the Supabase database.

| Route | What it does |
|---|---|
| `POST /api/plan/generate` | Auth → entitlement (1 free 3-day plan, then Premium) → budget feasibility → AI chain in the background. Returns `202 {menu_id}`; the app watches `menus.status`. Impossible budgets return `422 budget_too_low` with `minimum_budget_eur` and `max_days_for_budget`. |
| `POST /api/billing/checkout` | Stripe Checkout for `weekly` €8 / `monthly` €20 / `yearly` €200. Refuses if a live subscription exists (no double charging); idempotency key per user+plan+10 min. |
| `POST /api/billing/cancel` | ≤48 h after a payment: full refund + immediate cancel (refund idempotency key per invoice). Later: cancel at period end. |
| `POST /api/billing/portal` | Stripe customer portal. |
| `GET /api/billing/return` | Return page from Stripe → deep link `koshiyam://billing`. |
| `POST /api/stripe/webhook` | Signature-verified, `stripe_events` de-duplication, re-fetch-and-upsert subscription sync. |
| `POST /api/account/delete` | GDPR erasure (cancels Stripe, deletes customer data and the user). |
| `GET /api/cron/normalize` | Daily AI Data Structurer for products the rules could not map. |
| `GET /legal/{terms,privacy,eula,refund,disclaimer}/{bg,en}` | Legal documents rendered from `legal/`. |
| `GET /api/health` | Liveness + price-data freshness per chain. |

## AI pipeline (`src/ai`, `src/planner`)

1. **Deterministic pre-filter** (`domain/safety.ts`): allergens (EU-14), diet, dislikes, child safety.
2. **Budget feasibility** (`domain/feasibility.ts`) before any AI call.
3. **Agent 2 — Nutrition & Safety**: may only *remove* ingredients; sets calorie needs and guidance.
4. **Agent 3 — Chef**: menu from the allowed, priced ingredients only (schema-constrained ids).
5. **Safety net**: every recipe's ingredients *and text* are checked again; any hit rejects the plan.
6. **Grocery maths** (`domain/grocery.ts`): pack rounding, cheapest offer, promos, low-quality
   avoidance, weekly shopping trips, perishables front-loaded into the first 24–48 h, cook-by dates.
7. Over budget / late perishables / bad structure → retry with precise feedback (max 3).

Agent 1 (Data Structurer) runs in the daily cron, not per request. All agents use
`claude-opus-5-5` with structured outputs and server-side refusal fallback (`fallbacks: "default"`).

## Develop

```bash
npm install
npm test          # vitest: safety net, grocery maths, feasibility, webhook idempotency
npm run typecheck
```

## Deploy

1. Vercel project with **Root Directory = `backend`**, env vars from `.env.example`.
2. `STRIPE_SECRET_KEY=... PUBLIC_BASE_URL=... npm run stripe:setup` (creates products, prices
   with lookup keys and the webhook; prints `STRIPE_WEBHOOK_SECRET`).
3. In Stripe: set the Terms of Service URL (`/legal/terms/bg`), enable the customer portal,
   and turn on "Send emails about upcoming renewals".

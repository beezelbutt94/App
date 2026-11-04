# KoShiYam expert board

Implemented for Peshets LTD on `enhance/nutrition-budget-system-tests`. Current primary domains are
`koshiyam.app`, `admin.koshiyam.app` and `api.koshiyam.app`. Old aliases remain compatible. This is
software meal-planning assistance, not clinical certification or financial advice about investments.

The exact six versioned system prompts are in [boardPrompts.ts](../backend/src/ai/boardPrompts.ts).
Prompts give models narrow advisory responsibilities; code grants no tools, credentials or SQL access.

| Expert | Input | Output and final authority |
|---|---|---|
| Dietologist | Diet/allergies/ages, optional adult target, code-cleared ingredient composition | May remove more foods and give guidance. Deterministic allergy/diet/quantity checks and ingredient-derived nutrition remain mandatory. |
| Financist | Approved budget, feasibility estimate, pack data and later Chef quantities | Advice cannot approve amounts. Whole-pack comparisons and PostgreSQL numeric arithmetic audit the final cart. EUR source prices; BGN is a labelled conversion at 1.95583. |
| Logistics | Selected store IDs, confirmed pantry IDs, trip dates and shelf-life references | Resolve only selected internal stores. Short-life catalogue entries get at most two days after shopping. Grocery cook_by/risk drive existing Android reminders. |
| Head Chef | Cleared/priced foods, portions, meal slots, nutrition and financial guidance | Structured recipes with raw/drained weights, difficulty/cuisine, cooking instructions and baker-percentage guidance. All drafts and swaps are validated after generation. |
| CMO | Bounded TinyFish public food-trend results and mapped current Varna pricing | Original BG SEO draft with citations, queued pending review. Recipe quantities can be deterministically costed only when supplied; missing evidence stays uncosted. |
| CEO | App-scoped subscription/MRR metrics, token estimates, scraper outcomes and quarantines | Admin-only measured dashboard and requested model briefings. Recommendations cannot change any platform settings. |

## Sequential controller and hand-offs

```mermaid
flowchart LR
  T[TinyFish public ingestion] --> V[Validate and map cached offers]
  V --> L[Logistics: store identity and deadlines]
  L --> D[Dietologist: hard exclusions and review]
  D --> F[Financist: feasible budget and pack economics]
  F --> C[Chef: structured recipes]
  C --> G[Safety, nutrition, freshness and SQL basket audit]
  G --> U[Existing mobile menu projection]
  T --> M[CMO pending drafts]
  G --> A[CEO aggregate monitoring and quarantine]
  M --> W[Protected Next.js admin channel]
  A --> W
```

`backend/src/board/controller.ts:runBoardPlan` is called by the real background generation route.
It takes `PlanInputs` (typed preferences, ingredients, selected stores and offers), caps short-life
references, runs deterministic feasibility, calls generation, and requires the SQL audit before save.
The AI path executes Logistics -> Dietologist -> Financist -> Chef. The existing library fast path
uses the same deterministic constraints without paying for unnecessary model narratives. Each novel
Chef draft has at most three attempts. New advisor/CEO requests have a 20-second per-provider timeout;
CMO drafting has 45 seconds. Their SDK retries are disabled; provider failover remains bounded.

`savePlan` explicitly projects recipes, days, notes, guidance and a numerical audit into the existing
mobile format. It never serializes board queues, operational briefings, other users, prompts or credentials.
The separate admin handler is `GET/POST /api/health?admin=board`; reusing an existing function preserves
Vercel deployment entrypoint limits. Store matching keeps `/api/stores/match` through a protected dispatcher.

## Hard nutrition and financial rules

Allergies and excluded foods cannot be reinstated by any expert. Negative/nonfinite/excessive ingredient
amounts are rejected. Calories and complete macros derive from ingredient quantities; unknown nutrients
stay unknown. Children keep a separate approximate reference allowance when adults change calorie targets.
Strict low-carb excludes specified sugars/refined starches and high-starch staples. For complete adult
days, code also rejects more than 50 g total carbohydrate for keto or 130 g for low-carb; missing composition
cannot certify these strict caps. These are conservative planning bounds, not measured glycaemic index,
net-carbohydrate ketosis or diabetes treatment.

The library optimizes produce, adult-reference energy/macros and protein-family variety within the hard
basket budget. Limited selections may leave soft goals unmet; notes disclose this. One/two selected meals
are partial plans. AI full-day drafts with gross nutrition gaps are rejected rather than labelled balanced.
See [PLANNER_QUALITY.md](PLANNER_QUALITY.md) for sources and bounds.

Bulk selection compares checkout packs, not only €/kg. A 1 kg pack is selected when its usable quantity and
full basket cost justify it; a cheaper €/kg sack must not force unnecessary spend or spoilage. Optional
quality upgrades keep a price reserve. Future expired discounts are removed; bounded regular-price forecasts
and the main branch's national/reference-price gap estimates are explicitly estimates, not store quotes.
The SQL function `board_audit_basket` calculates rounded line amounts and total with numeric arithmetic and
returns the reference BGN conversion. No model/client total is accepted. Store-match RPC permission is
explicitly granted to the server, avoiding reliance on hosted default grants.

## Scraps, pantry and 48-hour limits

Both library and AI swaps use the server-loaded cart. Every ingredient must already be assigned or a
confirmed pantry staple; the revised plan must fit the assigned quantities for each shopping trip and buy
no extra packs. Otherwise the app reports constraints. It does not invent a cheaper replacement.

Camera/barcode matching remains a user-confirmed pantry choice. The current pantry is an ingredient-ID
list, not a measured stock ledger: quantities/use-by are unknown and staples are assumed sufficient, with
an explicit warning. Photos, health profiles and credentials are never sent to TinyFish.

A promotion expiry is not a food use-by date. The catalogue provides shelf-life references, not verified
per-pack dates. The controller conservatively routes high-perishability items to days 1–2 of each trip;
users must check package dates. Existing Room cook_by/risk fields feed the offline WorkManager reminder.
Notifications still require permission and depend on Android scheduling. No physical notification acceptance
or actual cooking validation has been established. Baker percentages are generation instructions; they do
not establish that every library dough has been professionally kitchen-tested.

## Admin isolation and bounded automation

The website verifies its current Supabase user and `am_i_admin()` grant. Every board backend request also
checks the verified JWT, current confirmed/unbanned account, allowlisted email, immutable `app_admins` grant
and a still-live `auth.sessions` record. No user-editable `user_metadata.is_admin` claim is trusted.

A separate `BOARD_BRIDGE_SECRET`, present only in production web/API servers, signs method, path/query,
request body, JWT hash, timestamp and nonce. Signatures expire after 60 seconds and nonce insertion prevents
replay. Ordinary mobile JWTs, including an administrator's JWT without the server signature, cannot access
CMO/CEO results. Web credential forwarding is pinned to `https://api.koshiyam.app` and refuses redirects.

Board tables have RLS and no anon/authenticated grants. Only the server service role can use them. The
Next.js page `/admin/board` renders generated content as plain text, requires authorization on every action,
and disables repeat submissions while pending. Approval records a decision; it never publishes content,
sends messages or buys ads. CMO/CEO share an atomic cap of three paid attempts per UTC day, including failed
attempts. A separately authenticated daily cron can queue one marketing draft when `BOARD_CMO_SCHEDULED=1`.

CMO costing uses current mapped Varna offers only, excludes stale chains/forecasts, checks units and pack
coverage and runs the same SQL audit. It displays a modelled whole-pack basket, not a receipt, a consumed-food
cost or proof that the viral source's quantities are authentic. Incomplete source/pricing evidence remains
uncosted and needs editorial review. Search snippets alone often do not provide sufficient quantities.

A database BEFORE trigger immediately quarantines a price drop of at least 90% against the previous comparable
product/store observation within 30 days. Existing batch quarantine remains additional protection. Quarantined
rows stay recorded, are excluded from offers and are shown to the admin; the model cannot release them.

## Ingestion and deployment prerequisites

TinyFish is the new default price-ingestion source. Its existing browser API and strict parsing feed the
canonical mapper and price writer. Four configured permitted retailer sites are supported; inaccessible or
unpermitted sites are not bypassed. This is not complete supermarket coverage. Legacy direct-source commands
remain available for compatibility. Google Places matching remains available as a separate official-API task;
TinyFish-only mode does not silently run unrelated web scrapers or overwrite verified place IDs.

Every ingestion mode now reads `TINYFISH_API_KEY` only from the job environment. The owner added the Actions
secret; main dry run 41851137099 authenticated and started four requests, but TinyFish then rejected all four
under its usage policy. No provider-policy bypass was attempted. The schedule remains in legacy mode pending
provider resolution; GOOGLE_MAPS_API_KEY remains absent/unverified. Manual dispatch supports a provider override
and `dry_run=true` for provider parsing without DB writes; provider usage applies. `check_config=true` instead
runs a read-only restricted-DB identity/schema check with no provider requests or writes. Required TinyFish errors
or degraded/empty mapping fail the job; optional legacy supplements remain warnings.

Migration `20261104152337_isolate_scraper_provider_credentials.sql` was applied live after provider authentication.
It revokes the scraper role's legacy provider-secret RPC capability, preserving the Vault value and unrelated
owner/server consumers. Hosted checks confirm provider-secret EXECUTE false, Vault schema access false, profile
read false and price INSERT true. Source removes both the RPC and direct-Vault fallbacks in every mode. This
reduces the database-role-to-provider connection; it does not establish that a database owner or API runtime
compromise is harmless. Inspect the actual Actions DB identity with the read-only configuration dispatch.

Both new migrations were applied and their hosted grants/arithmetic verified on 4 November. A fresh
BOARD_BRIDGE_SECRET was configured in the production web/API projects, never in Android, NEXT_PUBLIC
variables, previews or the scraper. Source integration/deployment and authenticated UI acceptance remain pending. Enable `BOARD_CMO_SCHEDULED` only after the migration, provider and queue smoke tests. No secrets are
in this repository. Signed APK launch acceptance remains a separate HOLD gate.

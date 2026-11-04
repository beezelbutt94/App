# Estimate disclosure repair — 4 November 2026

Prepared locally against remote main546210c18fabecb7463e729098122becba01a23f in
/workspace/scratch/koshiyam-ops-repair. No deployment, database write or ingestion.

## Reproduced defect

`withEstimates` can use fixed reference prices, but `priceNotes` described all estimates
as national averages. `savePlan` selected warning items using candidate ingredient hints
instead of the actual purchased offer source. Original-source regression tests reproduced
missing disclosure and a misleading note on a real-price purchase with an unused hint.

## Repair

BG/EN menu notes identify selected baseline/reference estimates and state they are not
confirmed store offers. Repeated ingredient names are listed once. Cost breakdown adds
`has_estimated_prices`, `estimated_price_line_count`, and per-line `price_source`/`product_id`.
Existing chain-staleness fields retain their meaning. No arithmetic, budget, allergy
constraint, authentication or schema changes were made. Android already displays plan
notes and configures JSON decoding to ignore additive unknown keys. New metadata does not
retroactively update previously saved menus or add a new Android badge.

## Verification

- Original-source regression: four new cases failed for the demonstrated contract gaps.
- Focused estimate/offers suite:13tests passed, including stale-chain compatibility.
- Parent independently ran backend typecheck and the full integrated suite:40files,
  **241tests passed**, exit0, at09:54UTC (26.56s suite duration).
- Combined patch application check against a pristine546210c index passed; diff whitespace
  check passed. Parent reviewed selected-offer classification, truthful text and additive
  compatibility; deterministic safety checks remain unchanged.

Artifacts: `/workspace/scratch/estimate-disclosure-repair.patch` (this repair only) and
`/workspace/scratch/combined-operations-all3-repair.patch` (also baseline-age protection
and the Vercel function-count repair). Existing earlier artifacts and unrelated source work
were preserved. Changes are saved in a local repair branch after testing; they are not pushed, merged or deployed.

Owner blockers remain Actions account capacity, hosted Google OAuth configuration and
exact signed-APK acceptance. The patch is not evidence of operational recovery or launch readiness.

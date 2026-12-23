# Planner acceptance matrix — 11 November 2026

> **Status on 23 December 2026: a record of the priced planner.** Since 21 December a menu is made from the
> household's settings only, with no prices, budget or shops. The columns about the basket and the budget below
> describe code that no longer exists. Today's figures are in
> [PLANNER_MATRIX_2026-12-23.md](PLANNER_MATRIX_2026-12-23.md).

Ten households from `docs/KO_SHI_YAM_AUDIT_FOR_CLAUDE.md` (P0 item 2), run through the production library planner and
the saved-list pipeline by `backend/test/householdMatrix.test.ts`.

**What this proves:** planner rules on the test catalogue (fixture prices, one fixed seed).
**What it does not prove:** live prices, the deployed site, authenticated flows or any Android build. Those remain open
in the audit.

Regenerate with `MATRIX_OUT=/tmp/matrix.md npx vitest run test/householdMatrix.test.ts` in `backend/`.

## Rules checked for every household

Every day and meal present; diet, allergy and exclusion safety on ingredients and recipe text; nothing unbuyable or
bought after it would spoil; basket inside the budget; every recipe quantity covered by the list; egg limits; whole
packs except products sold by weight; pantry items not bought again; no repeated dishes beyond the variety rule.
Case 4 also checks no whole nuts with a child under 5 and no honey with a baby under 1. Case 9 expects a refusal with
the minimum workable budget. Case 10 expects estimated lines to be marked as estimates.

## main at a6b35db

All ten pass the rules above. The figures show the open quality problem from #243: omnivore families with most of
their budget unspent get meat or fish in one or two mains a week.

| Case | Household · diet · days · budget | Result | Basket (share of budget) | Distinct dishes | Meat or fish mains | List lines |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 1 Single adult | 1+0 · omnivore · 7 d · 45 EUR | PASS | 44.62 EUR (99%) | 15 | 0/14 | 23 (0 estimated) |
| 2 Two adults | 2+0 · omnivore · 7 d · 90 EUR | PASS | 82.21 EUR (91%) | 20 | 0/14 | 33 (0 estimated) |
| 3 Family, children 5 and 9 | 2+2 (5, 9) · omnivore · 6 d · 300 EUR | PASS | 112.01 EUR (37%) | 16 | 1/12 | 33 (0 estimated) |
| 4 Family, children 1 and 5 | 2+2 (1, 5) · omnivore · 6 d · 200 EUR | PASS | 103.44 EUR (52%) | 17 | 2/12 | 33 (0 estimated) |
| 5 Family, teens 14 and 16 | 2+2 (14, 16) · omnivore · 6 d · 250 EUR | PASS | 139.37 EUR (56%) | 17 | 3/12 | 36 (0 estimated) |
| 6 Three adults, children 4, 8, 12 | 3+3 (4, 8, 12) · omnivore · 7 d · 350 EUR | PASS | 188.31 EUR (54%) | 20 | 1/14 | 37 (0 estimated) |
| 7 Mixed diet, one vegan adult | 2+2 (6, 10) · omnivore · 6 d · 250 EUR | PASS | 119.58 EUR (48%) | 15 | 0/12 | 29 (0 estimated) |
| 8 Milk allergy, no mushrooms or onions | 2+0 · omnivore · 7 d · 110 EUR | PASS | 109.30 EUR (99%) | 16 | 9/14 | 28 (0 estimated) |
| 9 Impossible budget | 2+2 (5, 9) · omnivore · 7 d · 15 EUR | PASS (refused: budget_too_low, minimum 70.00 EUR, covers 1 d) | — | — | — | — |
| 10 Stale prices (6 real, rest estimated) | 2+0 · omnivore · 7 d · 120 EUR | PASS | 70.15 EUR (58%) | 19 | 3/14 | 37 (33 estimated) |

## This branch

All ten pass, including one rule main fails: an omnivore household on a comfortable budget (55 EUR or more per person
a week) gets meat or fish in at least a quarter of its mains. Cases 3, 4 and 6 fail that rule on main.

| Case | Household · diet · days · budget | Result | Basket (share of budget) | Distinct dishes | Meat or fish mains | List lines |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 1 Single adult | 1+0 · omnivore · 7 d · 45 EUR | PASS | 44.62 EUR (99%) | 15 | 0/14 | 23 (0 estimated) |
| 2 Two adults, pantry | 2+0 · omnivore · 7 d · 90 EUR | PASS | 71.40 EUR (79%) | 20 | 1/14 | 26 (0 estimated) |
| 3 Family, children 5 and 9 | 2+2 (5, 9) · omnivore · 6 d · 300 EUR | PASS | 149.48 EUR (50%) | 17 | 4/12 | 40 (0 estimated) |
| 4 Family, children 1 and 5 | 2+2 (1, 5) · omnivore · 6 d · 200 EUR | PASS | 133.07 EUR (67%) | 16 | 5/12 | 38 (0 estimated) |
| 5 Family, teens 14 and 16 | 2+2 (14, 16) · omnivore · 6 d · 250 EUR | PASS | 165.58 EUR (66%) | 17 | 4/12 | 39 (0 estimated) |
| 6 Three adults, children 4, 8, 12 | 3+3 (4, 8, 12) · omnivore · 7 d · 350 EUR | PASS | 216.24 EUR (62%) | 21 | 5/14 | 39 (0 estimated) |
| 7 Mixed diet, one vegan adult | 2+2 (6, 10) · omnivore · 6 d · 250 EUR | PASS | 131.77 EUR (53%) | 17 | 0/12 | 33 (0 estimated) |
| 8 Milk allergy, no mushrooms or onions | 2+0 · omnivore · 7 d · 110 EUR | PASS | 109.30 EUR (99%) | 16 | 9/14 | 28 (0 estimated) |
| 9 Impossible budget | 2+2 (5, 9) · omnivore · 7 d · 15 EUR | PASS (refused: budget_too_low, minimum 70.00 EUR, covers 1 d) | — | — | — | — |
| 10 Stale prices (6 real, rest estimated) | 2+0 · omnivore · 7 d · 120 EUR | PASS | 86.68 EUR (72%) | 20 | 5/14 | 43 (39 estimated) |

Case 2 on this branch also stocks a pantry (oil, salt, rice, flour), so its basket is not comparable with the
main table above. Added after the main run, from the owner's build brief (section 9, item 1): counted food in whole
pieces, only catalogue food on the list, no tofu for omnivores in any case, pantry items never bought again.

## Still open

- Cases 1 and 2 (tight budgets) have no meat or fish main at all on either branch. The budget is 91–99% spent, so this
  is a price limit on the test catalogue, but it should be checked against live prices.
- Case 7: the shared dishes are vegan, as required; whether the meat eaters' add-ons are enough needs an owner decision.
- Spending stays at 50–67% of a comfortable budget. Whether more of it should be used is a product decision.

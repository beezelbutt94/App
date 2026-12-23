# Planner acceptance matrix — 23 December 2026

Ten households, run through the production library planner and its ingredient list by
`backend/test/householdMatrix.test.ts`. This replaces the figures of
[PLANNER_MATRIX_2026-11-11.md](PLANNER_MATRIX_2026-11-11.md), which were measured when the planner priced a
basket inside a budget. Since 21 December a menu is made from the household's settings only: there are no prices,
no budget and no shops, so the columns about them are gone.

**What this proves:** the planner's rules on the recipe library and the ingredient catalogue, with one fixed seed.
**What it does not prove:** the deployed site, signed-in flows or any Android build. Case 8 passes the planner's
rules, but the service refuses every household with a declared allergy before it plans
(`backend/src/planner/allergyHold.ts`); whether to serve them is the owner's decision.

Regenerate with `MATRIX_OUT=/tmp/matrix.md npx vitest run test/householdMatrix.test.ts` in `backend/`.

## Rules checked for every household

Every day and every meal present. Diet, allergy and exclusion safety on ingredients and on recipe text. Nothing
listed after it would spoil. Every recipe quantity covered by the list. Egg limits. No repeated dishes beyond the
variety rule (menus of five days or more). Counted food listed in whole pieces. Every line a catalogue
ingredient. Tofu only for a household that chose a plant-based diet. Where everyone at the table eats meat, meat
or fish in at least a quarter of the lunches and dinners.

Case 2 also checks that naming favourite foods brings more dishes with them than the same household gets without
naming any. Case 4 checks that there are no whole nuts while a child is under 5, and no honey with a baby under 1.
Case 5 checks that teenagers count as adult portions and need more food than children aged 5 and 9. Case 7
checks that the shared base of every dish suits the vegan adult, which is why it has no meat or fish main. Case 8
checks that no ingredient carries milk and that the two excluded foods are absent. Case 9 expects a refusal
(`no_recipes`) where nothing is left to cook from, and also where one meal of the day has no dish left. Case 10
expects no added sugar or honey and fewer calories than the same household's usual week (between 1500 and 2000
kcal a day).

The calorie column is the average of a day's meals for one adult portion.

## Branch `ccr-5e79fd38-xcrwpe` on 23 December 2026

All ten pass.

| Case | Household · diet · days | Result | Distinct dishes | Meat or fish mains | kcal per adult per day | List lines |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 1 Single adult | 1+0 · omnivore · 7 d | PASS | 20 | 9/14 | 2194 | 44 |
| 2 Two adults, favourite foods | 2+0 · omnivore · 7 d | PASS | 21 | 9/14 | 2129 | 41 |
| 3 Family, children 5 and 9 | 2+2 (5, 9) · omnivore · 6 d | PASS | 17 | 7/12 | 2193 | 41 |
| 4 Family, children 1 and 5 | 2+2 (1, 5) · omnivore · 6 d | PASS | 17 | 8/12 | 2162 | 44 |
| 5 Family, teens 14 and 16 | 2+2 (14, 16) · omnivore · 6 d | PASS | 17 | 7/12 | 2193 | 41 |
| 6 Three adults, children 4, 8, 12 | 3+3 (4, 8, 12) · omnivore · 7 d | PASS | 20 | 10/14 | 2168 | 42 |
| 7 Mixed diet, one vegan adult | 2+2 (6, 10) · omnivore · 6 d | PASS | 16 | 0/12 | 2170 | 34 |
| 8 Milk allergy, no mushrooms or onions | 2+0 · omnivore · 7 d | PASS | 16 | 12/14 | 2178 | 36 |
| 9 Nothing left to cook from | 2+0 · omnivore · 7 d | PASS (refused: no_recipes) | — | — | — | — |
| 10 Weight loss, low sugar | 2+0 · omnivore · 7 d | PASS | 19 | 9/14 | 1813 | 40 |

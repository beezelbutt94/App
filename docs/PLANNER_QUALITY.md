# Nutrition-aware and budget-aware planning

> **Status on 23 December 2026: partly a record.** Since 21 December a menu is made from the household's settings
> only. The planner prices no basket, has no budget, chooses no shop products and reads no promotions, so
> everything below about prices, packs, budgets, reserves, premium upgrades and projected quotes describes code
> that no longer exists. What still holds: the limits stated in the first paragraph, the safety rules (diet,
> allergies, exclusions, child rules), the nutrition and variety goals, and the commands under "Reproduce the
> measurements". See `docs/LAUNCH_READINESS_2026-12-12.md`, section 4.

This is a general household meal planner. It is not a clinical dietitian, a diagnosis tool, or proof that an
individual's nutrient needs are met. It does not know body weight, height, sex, activity, pregnancy, medical
history, infant feeding stage, supplements or laboratory results. Food costs exclude travel, utilities,
non-food purchases and any infant feeding costs not present in the ingredient catalogue.

## Sources and references

Reviewed 3 November 2026:

- [WHO: Healthy diet](https://www.who.int/news-room/fact-sheets/detail/healthy-diet): adults/ages 10+ should
  aim for at least 400 g of fruit and vegetables daily; ages 2–5 and 6–9 have different reference amounts
  (250 g and 350 g). Children have different energy and fat needs. For young children avoid added salt
  and sugar, use diverse foods and appropriate preparation. These are population references.
- [EFSA: Dietary Reference Values summary](https://www.efsa.europa.eu/sites/default/files/2017_09_DRVs_summary_report.pdf):
  adult total-fat reference range 20–35% of energy; ages 1–3 have a different range (35–40%). Adult bounds
  must not be represented as an assessment of young children's dietary adequacy.

The catalogue contains kcal, protein, carbohydrate and fat values. It does not provide enough information
to verify fibre, sodium, free sugars, saturated/trans fats, iron, calcium, B12 or overall micronutrient
adequacy. Raw recipe weights, approximate reference values and rounding introduce uncertainty. Unknown
nutrition stays unknown; the app does not turn missing values into zero-fat or zero-protein claims.

## Order of decisions

1. Preserve declared allergies, diets, exclusions, permitted ingredient units and food-safety checks.
2. Fill the requested calendar days and meal slots; a seven-day request must contain all seven days.
3. Price the complete shopping basket with real pack rounding and the selected stores. Pantry items are
   assumed already available; quantities at home are not an inventory guarantee.
4. Within that budget, improve food-group variety, substantial daily produce, adult-reference calorie
   balance, protein and fat distribution. Standard adult goals are not imposed as child requirements.
5. Reduce checkout spend without lowering the attained balance score, protein floor or main-protein
   variety. This is a bounded heuristic, not proof of a globally optimal mathematical solution.

## Library planner

- Ingredient amounts determine energy and macros. The adult target is an explicit adult preference,
  or the existing 2200-kcal planning reference; an AI model cannot silently change that target.
- Children's approximate reference allowance remains independent of changes to the adult calorie
  target, including mixed-diet add-ons. This fixes an adult calorie reduction shrinking children's food.
  These estimates are not individualized paediatric meal prescriptions; age in years alone is insufficient
  to assess infant feeding or medical needs.
- Prefer roughly 90–110% of adult-reference energy, at least 400 g adult-reference fruit/vegetables,
  and the existing vegetable/main-protein variety goals when the selected foods and budget allow.
- Strict keto/low-carb full-day adult plans must stay within conservative total-carbohydrate caps
  of 50/130 g respectively, or report failure. Unknown composition cannot verify those caps. These are
  not measured GI, net-carbohydrate targets or a diabetes-treatment prescription.
- Standard adult-reference fat target: 20–35% of energy; protein soft floor: 12%. Keto/low-carb selections
  do not get the standard fat ceiling. Therapeutic diet efficacy, ketosis and net-carbohydrate targets
  are not verified; fibre data is unavailable. High-protein targets apply to adult preferences only.
- Rotate main protein families, aiming for four when available. Avoid adjacent-day dish repetition
  across different meal types. Ten eggs per adult-equivalent week is an internal variety goal, not a
  clinical cholesterol limit. Restrictive selections that cannot meet it get an explicit warning.
- Randomized tie-breaking varies separate requests while a fixed menu seed remains reproducible.
  Narrow selections/tight budgets can require less variety; safety and basket cost are never relaxed.
- A complete adult day with known ingredient-derived energy outside 75–125% of the adult target is
  rejected and tried again within the bounded attempt list. Tighter balance/produce goals remain soft;
  limited selections return explicit shortfall notes. Novel AI drafts get up to three attempts to fix
  all gross energy, protein, fat and produce failures, then fail instead of silently accepting them. Strict carbohydrate caps are also hard constraints.
- A bounded final cost pass reuses packs across different dishes while preserving attained nutrition
  and variety. Per-attempt basket caching is bounded and is never shared across users.

The initial neighbour/variation/egg improvements were reviewed from the planner portion of
[PR #43](https://github.com/beezelbutt94/App/pull/43), head
`e960bf1701bf939ef4cde3ddb2c8ac4284a88812`. Other store/security changes in that PR are not included here.

## AI recipe and menu generation

The model receives the known ingredient P/C/F values, full pack prices, validity dates and pantry flags.
Card-only discounts are not treated as guaranteed prices. Instructions prioritize ingredient reuse,
variety, raw/drained quantities, child-safe preparation and a practical price-change reserve.

Code recalculates calorie labels from known ingredient quantities. Structural checks reject wrong meal
slots and duplicate recipe IDs. Full-day adult drafts with grossly insufficient/excessive energy, too
little protein, excessive fat under standard preferences, or negligible produce are retried with specific
feedback. One/two selected meals are marked as partial plans rather than a complete daily nutrition
assessment. Mixed-diet adult add-ons are included in adult assessment; child-only groups do not get
adult nutrient bounds. This improves controlled AI responses; live provider quality still requires real
provider access and separate acceptance.

## Financial rules and future shopping trips

A €1/kg bulk sack is not cheaper at checkout if a small pack costs less for the quantity needed. Compare
whole baskets; do not subtract leftovers already paid for. Optional premium upgrades normally stop at
90% of the budget, retaining room for price changes. Free or cheaper quality improvements remain allowed.
Nutrition-essential purchases can use the actual approved budget; the reserve is not a hard rejection rule.

A price/promotion that expires before a shopping trip cannot be used as a current quote for that trip.
Valid quotes take priority. If none remain, the last regular price can be projected for up to 30 days,
with the discount and card price removed and the result explicitly tagged `baseline`/estimated. Old or
malformed dated quotes cannot create an indefinite forecast. Availability and future shelf prices are
not guaranteed. Product upgrades and recipe swaps use the same date restrictions. Data-source badges
and advice must retain that uncertainty; projected prices are not a retailer commitment.

## Reproduce the measurements

From the repository root:

```sh
npm run typecheck --prefix backend
npm test --prefix backend
backend/node_modules/.bin/tsx backend/scripts/planner-evaluation.ts /tmp/planner-fixtures.json
```

The evaluation makes one menu from the recipe library for each household scenario, over the fixture catalogue.
It checks exact calendar and meal coverage, allergy and diet validation, freshness, and that the list covers
every recipe. It no longer takes a price snapshot. The ten-household matrix is in
`docs/audit/PLANNER_MATRIX_2026-12-23.md`.

Live payments, deletion, email delivery, Google login, offline/device lifecycle, accessibility and the
exact signed release APK require their own acceptance evidence. A green software suite is not a
completed clinical assessment or launch approval.

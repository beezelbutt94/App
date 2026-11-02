# КоШиЯм market review — 2 November 2026

## Recommendation

Keep the focus on a complete Bulgarian household menu priced from the user's selected shops.
Prioritize price freshness, enough food for every recipe, reproducible variation and practical
pantry use. Validate demand and savings before expanding into social content, referrals or
receipt OCR. Recipe count alone is a weak differentiator against established libraries.

This is a focused desk review of public product pages, not a market-size estimate, a user study,
or proof that no other Bulgarian competitor exists. Feature absence in a page does not prove
absence in that product. Prices below are those advertised on the retrieved pages and may vary
by country, tax, store and billing date.

## Evidence and implications

| Alternative | Observed on official sources | Implication for КоШиЯм |
| --- | --- | --- |
| [Mealime](https://www.mealime.com/) | Free meal planning, personalization and automatic categorized grocery lists | A generated grocery list is an expected core feature. Make completeness and ease of shopping dependable. |
| [Samsung Food](https://samsungfood.com/) and [Food+](https://samsungfood.com/food-plus/) | Recipe saving, shared plans/lists; Food+ advertises tailored 7-day plans, nutrition goals, an automated food list and soon-to-expire ingredient search. Advertised $6.99/month or $59.99/year after 7 days free, with country-dependent pricing. | Generic AI personalization and large recipe counts are already available. Local pack prices and credible budget control must justify our subscription. Do not compare USD prices directly to EUR without a local checkout check. |
| [Sorted Sidekick](https://www.sortedfood.com/sidekick) and [its recipe-pack description](https://www.sortedfood.com/blog-recipe/meet-sorted-sidekick) | Smart weekly shopping lists, guided cooking, shared ingredients across three-recipe packs, food-waste reduction and a 30-day trial. No recurring subscription price was confirmed on the retrieved landing page. | Optimize shopping packs and leftovers across meals, rather than randomizing recipes independently. A whole useful planning cycle makes a stronger trial than a feature list. |
| [Broshura.bg](https://www.broshura.bg/) and [its Android listing](https://play.google.com/store/apps/details?id=com.imperiamobile.broshurabg) | Bulgarian retailer brochures, offers, city/store discovery and free app distribution | Deal discovery already has local alternatives. Explain the extra outcome: turning shop offers into a usable family menu and sufficient basket. Brochures are not a guarantee of stock. |
| [Kaufland Bulgaria](https://www.kaufland.bg/broshuri.html) | Current leaflets; links to its app offering shopping lists, receipts, coupons and weekly offers | A receipt feature alone is not a differentiator. Keep ordinary prices and loyalty prices distinct and avoid extra shop trips for tiny savings. |

## Product changes, in priority order

1. **Trustworthy prices and complete baskets (release gate).** Show estimate/freshness information,
   retain missing-item warnings, measure ingredient matching and validate actual pack coverage.
   Do not fabricate offers to fill gaps. Measure successful plans, missing ingredient rate and
   difference between displayed basket and a sampled real purchase.
2. **Useful variety (implemented in this change).** Use a different request seed for each new menu,
   retain deterministic replay by menu ID and compare whole-basket totals during budget repair.
   Preserve diet, allergen, freshness and quantity checks; randomness cannot take precedence.
3. **Recipe coverage (expanded from 78 to 100 in this change).** Add distinct affordable dishes,
   especially plant-based mains and breakfast options, with bilingual instructions, catalogue IDs
   and calculated nutrition. Expand further from failures in real store/diet combinations; do not
   inflate the count with renamed duplicates. Automated checks do not replace cooking/editorial review.
4. **Pantry quantities and expiry (next experiment).** The current staple yes/no pantry can avoid
   repeated purchases, but it does not track finite stock. Pilot quantities and expiry for a small
   set of common ingredients before barcode/receipt automation. Measure avoided purchases and corrections.
5. **Favorites and simple edits (next experiment).** Let users keep meals they liked and replace
   one meal without rebuilding a whole week. Meal swaps exist; favorite/repeat controls would improve
   repeat use. Research does not establish how much users will use this; validate with a small pilot.
6. **Trial and pricing (decision after pilot).** Existing €8/week, €20/month and €200/year need measured
   local value. Test a useful first planning cycle and record activation, week-two return rate and
   cancellation reasons. Do not change billing or trial entitlements without a product decision.

At an assumed 15% promotional saving, an €8 weekly subscription needs about €53.33 of weekly
spending simply to cover its price. The annual plan needs about €25.64/week (€200 / 52 / 0.15).
These are illustrative break-even calculations, not measured savings or willingness-to-pay evidence.
No savings percentage should be advertised as achieved without observed baskets.

## Deliberately deferred

Social/viral feed, referral billing, receipt OCR and a generic chat assistant. Each adds operational
cost and does little to repair an incomplete basket or stale prices. Revisit after the release gates
and a household pilot demonstrate reliable use.

## Access and verification limits

GitHub access was verified; PR #25 was already merged. The connected Supabase account returned
`projects: []`, so live stores, product matching and price freshness could not be audited. GitHub's
Actions secrets endpoint returned 403, so scheduled-ingestion secret configuration was not verified.
Neither result proves that the production database is empty or that a specific secret is missing.
No production data, subscription price, entitlement or external account setting was changed.

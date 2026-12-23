# Competitive ledger — 11 November 2026

> **Status on 23 December 2026: written for a different product.** This ledger compares KoShiYam with products
> that build menus from shop promotions and prices. Since 21 December KoShiYam makes menus and recipes only, with
> no prices, budget or shops. The hypotheses about a savings total and about pricing a menu at one chain no longer
> apply to it. Where the recipe-only product stands against other recipe and meal planners has not been checked.

A dated record of who KoShiYam competes with, what was checked, and what is still unknown. It follows the format the
owner's build brief asks for: market, source, verified capability, unknowns, hypothesis, test. It supersedes nothing
in `MARKET_REVIEW_2026-11-02.md`; read both.

**Evidence levels**

- **Checked**: read from the product's own page or store listing on 11 November 2026 during desk research.
- **Brief**: stated in the owner's build brief of the same date; not re-checked here.

Nothing here comes from signed-in use of a competitor. Do not use any row for comparative marketing without
re-checking it first. Store ratings and prices change; re-check before quoting.

## Direct: menus built from Bulgarian promotions

| Product | Source | Capability | Level | Unknown |
| --- | --- | --- | --- | --- |
| Veliko | https://www.veliko.bg/ | Weekly breakfast, lunch and dinner from promotions at 19 chains; diet modes; 14 allergen filters; adult and child portions; shopping list; "what's in my fridge"; target-price alerts; Monday email; BG/EN/RU; presented as free | Checked | Company, data method, user numbers, pricing plans. Its mobile app was announced for Q3 2026 and was not in the stores on this date. Its rating and savings figures are its own marketing. |
| Flyva | https://flyva.app/en | Weekly plan from flyers at up to three stores, swap within the same deals, merged list with store per item, household sharing, pantry mode, recipe import from social video; weekly plan behind a subscription | Checked | Its published country list does not include Bulgaria. In-app store selection was not tested. Prices are not published. |

## Bulgarian price and promotion products

| Product | Source | Capability | Level | Unknown |
| --- | --- | --- | --- | --- |
| kolkostruva.bg (KZP) | https://kolkostruva.bg/opendata | Statutory daily store prices; open archives. KoShiYam's main input. | Checked | Chain coverage per day; correction policy. |
| Broshura.bg | https://www.broshura.bg/ | Flyers from 5,000+ stores, favourites, notifications; 1M+ Android downloads | Checked | Reviews complain about lost search, lost loyalty cards and overlapping flyers. |
| Знам Цените | Google Play `bg.znamcenite.mobile` | Promotions, product search, list by store, savings tracker; free, no ads | Checked | Scale beyond the developer's own statement. |
| Тарикат.БГ | https://tarikat.bg/ | Price per kg, litre or piece; "lowest in N weeks"; marks card-only prices; alerts; family list | Checked | No app listing found. |
| ПромоМания | App Store listing | Promotions and price comparison for four chains, store map, cart list | Checked | Scale. |
| Intak | https://www.intak.com.tr/bg/magazini | Store-level comparison and cheapest complete list from KZP data | Brief | Everything; not re-checked. |
| Cenograf, Спести Днес | https://cenograf.bg/ , https://spestidnes.com/ceni | Price comparison | Brief | Everything; not re-checked. |
| MrOferto | https://www.mroferto.bg/ | Flyer aggregation with validity periods | Brief | Everything; not re-checked. |
| Lidl Plus, Kaufland App, BILLA App | Retailer pages | Digital card, coupons, card-only prices, lists; one chain each | Checked | Whether any card price can be read lawfully by a third party. |

## International reference products

| Product | Source | What it is a benchmark for | Level |
| --- | --- | --- | --- |
| Samsung Food | https://samsungfood.com/food-plus/ | Free planner and list; paid pantry "use it up" and tailoring (US$6.99 a month or US$59.99 a year in the US) | Checked |
| Plan to Eat | Vendor page | Own-recipe planning, shared list by store and aisle (US$5.95 a month or US$49 a year) | Checked |
| Jow | https://jow.com/ | Menu to prefilled retailer basket; needs retailer integration | Checked |
| Mealime | Closing notice | Discontinued 21 October 2026 after being folded into one retailer's apps | Checked |
| AnyList, Paprika 4, Sorted Sidekick | Brief links | Shared lists; recipe import and cook mode; three recipes sharing ingredients | Brief |

## Hypotheses and how to test them

| # | Hypothesis | Test | Status |
| --- | --- | --- | --- |
| 1 | Bulgarian households judge a planner by whether the week looks like their food. An omnivore family on a comfortable budget expects meat or fish in a good share of mains. | `backend/test/householdMatrix.test.ts`; then a fresh production menu for the #243 household | Rule added in #255; production check open |
| 2 | A visible, honest savings total is the strongest reason to keep using the app. | Show weekly and cumulative savings from recorded shop prices only; measure return visits | Not built |
| 3 | "Same menu at one chain" answers the question people ask before a two-shop trip. | Price the saved plan per chain from existing offers | Not built |
| 4 | Card-only prices matter, and KoShiYam already stores the cards. | Add a card condition to offers; use it only for cards the household holds | Not built; needs a lawful source for card prices |
| 5 | Offline ticking in the shop is table stakes. | Signed-in phone test of `/app/shopping` with reception dropping | Built in #255; phone test open |
| 6 | Paywalling the weekly plan loses users while Veliko and Знам Цените are free. | Keep plan and list free; sell depth (more stores, alerts, pantry mode) | Owner decision |

## Benchmark tasks to time against two competitors

First family menu; swap one dinner; explain a total; import a recipe; share an aisle-sorted list; open a loyalty card
with no network. None has been timed yet.

## Do not build (current view)

AI-invented recipes for deal combinations (allergen risk under a deterministic promise); retailer checkout as a core
flow (little integration exists in Bulgaria); a flyer viewer (an entrenched ad-funded category); an ad-supported tier.

## Review cadence

Re-check the direct rows twice a week and record only significant changes, with the date and source.

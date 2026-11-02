# KoShiYam market and grocery roadmap — 2026-11-02

## Competitor snapshot (public marketing claims, not independently verified)
- Pazarko: price comparison, history, price-drop alerts, loyalty cards and shared lists across 30+ chains: https://pazarko.bg/
- Market Info: Lidl, Kaufland, Billa, T-Market, Metro, Fantastiko, BulMag; promotional lists: https://marketinfo.app/
- Shopi: brochures, cross-chain price comparison and lists: https://shopi.bg/en
- Savly: barcode scan, nutritional ratings and user-supplied prices; availability not guaranteed: https://savly.app/
- Veliko: deal-driven meal planning and grocery lists, direct competitor: https://www.veliko.bg/
- Kaufland's own app: loyalty coupons, offers, shareable shopping lists: https://www.kaufland.bg/moyat-kaufland/uslugi/app.html

## Product differentiation
The core promise must be a *feasible, safe and auditable household meal plan*, not a generic promotions directory. Show recipe ingredient requirements, actual pack purchases, store assignment, loyalty-card assumptions, total basket cost, missing/unpriced items and source freshness.

## Priorities
P0: Make 55 EUR budget failure deterministic and truthful; never label an over-budget basket as valid. Check cost minimization, pantry and pack rounding; retain explicit over-budget response if impossible.
P0: Grocery invariant tests: all used ingredients are either purchased or explicitly in pantry; purchased packs cover quantities; summed line totals equal basket total; missing/unpriced items block the 'complete' state.
P0: Per-offer validation: finite positive prices, valid packs, sale price <= regular price, expiry, currency and unit normalization. Label baseline estimates and prevent them from being presented as live prices.
P1: Coverage dashboard by chain, location, ingredient, product mapping and last successful scrape. Add stores only with verified chain/location identifiers and source provenance.
P1: Cross-store basket optimizer with optional maximum store count and trip overhead. Lowest item prices across five shops need not mean cheapest practical trip.
P1: Barcode/GTIN and package normalization (kg/l/pc), dietary/allergen provenance, explicit substitutions requiring user approval where safety is affected.
P1: Pantry and leftovers, recurring staples, waste-aware planning, and receipt/price corrections.
P2: History, price-drop notifications and loyalty discounts only where data rights and freshness allow.

## Data quality acceptance gates
- Each product: chain, branch scope, source URL, observed timestamp, valid-from/to, currency, quantity, normalized base unit, regular and conditional prices.
- Distinguish product price from per-unit price, and loyalty/coupon conditions from unconditional offers.
- Never fabricate missing stores, products, availability or live prices.
- Scraper use must comply with source terms and applicable rules.
- Report coverage denominators: ingredients needed by eligible recipes vs ingredients with purchasable current offers, by selected store.

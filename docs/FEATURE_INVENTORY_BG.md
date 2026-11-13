# KoShiYam — full inventory of tabs, windows, links and functions (vs. Bulgarian competitors)

13 Nov 2026. Status: **Live** = in the code today · **New** = added in PR #263 · **Missing** = recommended, not built.

## Competitors in Bulgaria (checked 13 Nov 2026)

| Product | What it does | What KoShiYam takes from it | Where KoShiYam is ahead |
|---|---|---|---|
| Market Info (marketinfo.app) | Brochures, promotions and current prices from Lidl, Kaufland, Billa, T Market, Metro, Fantastico; price comparison | Store filter, "what's on offer this week", price search | Turns offers into a menu and a whole-pack shopping list |
| Broshura.bg, Broshuri.net, GeoBuyer.bg, e-broshura | Brochure aggregators (supermarkets, tech, DIY) | One page with every chain's current brochure | Links straight to the chains' official brochures; no reselling of scans |
| Broshurko (iOS) | Weekly brochures in an app, notifications | Push "new brochure" alerts | Brochures connected to meals and budget |
| Lidl Plus, Kaufland Card XTRA, BILLA App, Fantastico app | Loyalty coupons, digital card, the chain's own brochure | Loyalty cards in one wallet | All chains together, plus planning |
| КЗП "Колко струва" (kolkostruva.bg) | Official price comparison of basic products | Official price source (already used for prices) | Turns prices into a weekly plan |
| Gotvach.bg, Kulinarno.bg, 1001recepti | Recipe catalogues, community | Recipe search, ratings, comments | Recipes priced from this week's offers, allergy filters |
| eBag, Glovo/Wolt Market | Online grocery delivery | "Send list to shop" | Store-neutral list, cheapest-basket view |

## Public website

| Tab / window | Path | Functions | Status |
|---|---|---|---|
| Home | `/`, `/en` | value, how it works, features, savings calculator, plans, FAQ, sign up / sign in, download | Live |
| Header | all pages | Как работи · Възможности · **Брошури** · Идеи и съвети · Блог · Общност · Изтегли · English · Вход · Създай профил · Admin (founder only) | Live, Brochures **New** |
| Brochures | `/broshuri`, `/en/brochures` | current brochures of Lidl, Kaufland, BILLA, Фантастико, T Market, CBA, METRO; grouped by store; validity; opens the official brochure; refreshed every morning, expired ones removed automatically | **New** |
| Blog | `/blog` (3 tabs) | Maintenance & changes, Tricks, Know your food (20 food categories), article pages, RSS | Live |
| Ideas & guides | `/guides` | searchable tips | Live |
| Community | `/forum`, `/forum/:id` | posts, replies, report, moderation | Live |
| Videos | `/media` | approved videos and brochures | Live |
| Download | `/download`, `/en/download` | APK, version, checksum, QR, install steps | Live |
| Help | `/help`, `/en/help` | account, menus, shopping, billing, Android, allergies | **New** |
| Legal | `/terms`, `/privacy`, `/eula`, `/refund`, `/disclaimer` (+ `/en/…`) | | Live |
| 404 / error | any | helpful links, support code | Live |
| Store finder map | — | map of nearby stores with opening hours and directions | Missing (directions per store exist in settings) |
| Price search | — | "how much is X this week" across chains (like Market Info / Колко струва) | Missing — data exists (`prices`, `baseline_prices`); needs a public page |
| Promotion list | — | product-level offers by chain and category, "ends soon" | Missing — data exists; needs a page |

## Account and sign-in windows

| Window | Path | Status |
|---|---|---|
| Sign in / sign up / Google | `/app/login`, `/en/app/login`, `/app/signup` | Live |
| Forgot password → new password | `/app/password-reset`, `/en/app/password-reset` | Live |
| Account: change email, change password, subscription, cancel, delete account | `/app/account` | Live |
| Email confirmation landing | `/app/auth/callback` | Live |

## Signed-in workspace (`/app`)

| Tab | Functions | Status |
|---|---|---|
| Моят ден (Today) | today's meals, open recipe, swap, week glance, generate menu | Live |
| Менюта | menu history, menu detail, print, CSV export, swap a dish (new or from recipe book) | Live |
| Рецепти | personal recipes, import from link, pin from menu | Live |
| Покупки | whole-pack list, confirmed / estimated / missing prices, check-off, by store | Live |
| Карти | loyalty cards with barcode | Live |
| Настройки | household, children and ages, diet, allergies, goal, style, tofu, stores near me, pantry, budget | Live |
| Профил | account settings | Live |
| Брошури (side menu) | link to this week's brochures | **New** |
| Onboarding | household → food → stores/budget → first menu | Live |
| Notifications | "new brochure", "price drop on your list", "menu ready" | Missing |
| Favourites store comparison | one store vs several, missing coverage visible | Missing (plan P2.4) |
| Pantry expiry | quantities and use-by, used first | Missing (plan P2.1) |
| Leftovers | planned second-day portions | Missing (plan P2.2) |
| Shared household | invite a partner to the same plan | Partly (DB support exists; no web screen) |
| Send list to delivery (eBag/Glovo) | export list in a delivery-friendly format | Missing |

## Android app

Today, Menu, Shopping, Recipes, More; offline list and cards; QR pairing. Live. **Missing**: brochures tab, the new
personalisation fields and child menus (plan P1.7), push notifications.

## Founder admin (`admin.koshiyam.app`)

Overview KPIs, People & roles, Finance, Catalog, Expert board, Community moderation, Videos & brochures, Blog — all Live.
**Missing**: a brochures agent run log (today: GitHub Actions "Brochures agent").

## Automatic agents

| Agent | Schedule | Status |
|---|---|---|
| Price scrapers (KZP open data, TinyFish flyers) | daily | Live |
| Maintenance (incident review, fix PRs) | daily | Live |
| Blog: maintenance notes, food knowledge, tricks | after merges, Mon/Wed/Fri, Tue | Live |
| Brochures: add current, archive expired | daily 06:41 Sofia | **New** |

## Recommended next steps (in order)

1. Public **promotions and price search** pages from the existing price data (closes the main gap vs Market Info and Колко струва).
2. **Notifications** (email first, then Android push): new brochure from my stores, price drop on items in my list.
3. Android: brochures tab and the new personalisation fields.
4. Store map with opening hours.
5. Pantry expiry, leftovers, store comparison (plan P2).

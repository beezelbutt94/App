# KoShiYam — evidence-based release и Cascade & Cache (05.11.2026)

## Метод
Прочетени през GitHub connector PR #149, #146, #145, #164, #165, source files и workflow jobs. Production Supabase прочетен без промени (list_migrations, list_tables и metadata за RLS). Никакви production SQL/сигнатурни, webhook или publish операции.

### Корекция спрямо първоначалния brief
- PR #149 вече е **closed/merged** към main; merge commit **7d0a035dddd40b4ebc707938e9d89977f6f3b0b8**. #139 е merged; #140, #143, #147 са closed, а функционалният им source е интегриран чрез #149.
- Първоначалният PR #149 няма signed artifact, но **след сливането main-only signing job е създал Draft signed APK кандидати**, включително PR #165.
- **Последен идентифициран кандидат #165:** source SHA e6f41aae48fcfba7d968e3db10c1f8b8c85b47a2, version 1.4.0+698.e6f41aa, versionCode 100698; certificate SHA256 a225c1c84a872886c0bff5a9d95343768651ffd330fa4b22e589841b88f45119; artifact SHA256 1ecd11adb2298b3a9aaae400f1d75710c7ba5a73a240498457e70726bce83269; signed source run https://github.com/beezelbutt94/App/actions/runs/42033362126.
- **PR #165 е Draft, open, не е merged и не е публично публикуван.** GitHub Actions https://github.com/beezelbutt94/App/actions/runs/42035587109 е **failure** само за job apk-download, step "Require exact APK acceptance before changing the public binary"; това е очакван fail-closed gate, а не доказателство за повреден подпис. В същия run release-quality, Android, backend, web и database jobs са успешни.
- В main docs/release/acceptance.json: status=not_ready, candidate=null, всички 13 формални gates=pending, approval=null. Следователно **NOT READY**, въпреки подписан кандидат.
- PR #145 (risk-based релаксация на 13 gates) е Draft, не е слят; **не отменя текущата main CI enforcement** и изричното gate изискване на #165.

## Android evidence matrix

| Проверка | Оценка | Точно доказателство | Следващо действие |
| --- | --- | --- | --- |
| Source интеграция | CONFIRMED | PR #149 merged, 7d0a035; android/app/src/main/java/bg/koshiyam/app/data/CatalogSyncRepository.kt; android/app/src/main/java/bg/koshiyam/app/data/local/LocalStore.kt | Source smoke от текущ main |
| Room v5→v6 емулатор | CONFIRMED | .github/workflows/android-room-emulator.yml; run https://github.com/beezelbutt94/App/actions/runs/41995715905 success; android/app/src/androidTest/java/bg/koshiyam/app/data/local/RecipeCatalogRoomUpgradeTest.kt | Physical signed install/upgrade |
| PR #149 source CI | CONFIRMED | .github/workflows/ci.yml; run https://github.com/beezelbutt94/App/actions/runs/41995715896 success | Не смесвай с accepted release |
| Signed build candidate | CONFIRMED кандидат / PENDING приемане | PR https://github.com/beezelbutt94/App/pull/165 и run https://github.com/beezelbutt94/App/actions/runs/42033362126 | Проверка exact SHA256, signer и versionCode от release owner |
| Формална release acceptance | BLOCKED | docs/release/acceptance.json (main), status not_ready; 13 pending | Датирани доказателства с tester и SHA |
| Candidate branch APK gate | FAILED (очаквано) | https://github.com/beezelbutt94/App/actions/runs/42035587109, apk-download | Не заобикаляй gate; изпълни приемане |
| Real-device upgrade 1.3.9 | MISSING / OWNER-ONLY устройство | Няма run протокол за installed 1.3.9 → PR #165 signed APK | Инсталиране и проверка на данни, account, tickmarks |
| Google+email authentication | MISSING | PR #164 Draft; невалидирани verification link/Google callback на двете платформи | Fresh-user authenticated smoke |
| Founder/admin RBAC | MISSING | Production app_admins има 1 row; не е UI/authorization E2E proof | Founder+normal RLS/permissions на Web+Android |
| 10 менюта / 14 алергена | MISSING | Няма реални QA протоколи и screenshots | 10 теста с различни домакинства и хранителни ограничения |
| Количества / offline | MISSING | Room CI е само частично покритие; README казва, че client не е wired to WorkManager/UI | End-to-end reconcile и realistic pack calculations |
| Billing | MISSING | Не са проверени Stripe billing flows срещу release кандидат | Checkout, retry, cancellation, entitlement |
| Поверителност и сигурност | MISSING | RLS/schema unit tests, но не и full candidate E2E | Два профила, delete, access isolation |
| Production recipe schema | BLOCKED | Production migration history последно 20261105052910; липсват recipe catalog таблиците | Apply reviewed migrations след staging QA |
| Юридически контакти и publish | MISSING / OWNER-ONLY | PR #166 Draft; website download не е обновен чрез #165 | Contact/email/terms approval, acceptance, published hash check |

### Production Supabase read-only snapshot
Project: koshiyam, schema public, 2026-11-05. 10 chains, 15 885 products, 635 080 price records (броят не доказва свежест), promotion_parse_cache с RLS=true и 0 реда. Няма promo_delta_sources, promo_capture_jobs или новите recipe catalog tables. Supabase security advisor посочва RLS без policy за няколко системни/private таблици; това не е автоматично публична уязвимост при REVOKE, нужни са проверки на grants и roles.

### Най-малка безопасна стъпка до валидиран signed APK
1. Избери exact кандидат #165 (не #152/#161 от по-стари SHA). Прегледай са валидни по текущ main всички source и dependencies. Ако main е променен след e6f41aa — нов signing run за новия SHA.
2. В staging/test Supabase приложи миграциите и negative RLS tests. Production application/rollout на каталога се активира **само след отделно разрешение**; draft recipes не се публикуват автоматично.
3. Release owner сверява original certificate fingerprint с инсталирания APK и manifest SHA256; без изнасяне на keystore.
4. Частен test: физическо Android устройство с текущ 1.3.9, инсталиране на exact signed #165 и проверка запазени grocery ticks, Room, sessions, offline; screenshots/logs.
5. Auth smoke Android + web: email confirm/reset и Google OAuth, founder и ordinary user; 10 menu tests/14 allergens/quantities, deterministic totals, billing, privacy, cross-account isolation.
6. Попълни acceptance.json с датата, tester, evidence URLs и exact candidate hash; re-run candidate CI до green. Само одобрен release PR може да замени web/public/download/koshiyam.apk, web/lib/download.ts, APK metadata заедно; провери публичен URL/hash и поддържай стар APK за rollback. Не твърди, че е извършено.

## PR #146 — Cascade & Cache evidence

**GitHub:** PR https://github.com/beezelbutt94/App/pull/146 Draft/open, mergeable=false, head bd6e9f995d7aa6a30e650a90d34f529c3632af63. Github Actions run https://github.com/beezelbutt94/App/actions/runs/41995237400 success. CircleCI reports green, но това е branch CI, не end-to-end feed.

| Стъпка | Изпълнено | Липсва/не е активирано | Файл |
| --- | --- | --- | --- |
| Conditional HEAD | HTTPS allowlist, 4-sec timeout, no redirects, validator fallback, 7-day check | Одобрени конкретни URLs, robots/terms и production flag | backend/src/finops/promoDelta.ts |
| Cron/queue | PROMO_DELTA_ENABLED=1 guard, CRON_SECRET, source limit 10, deduplicated enqueue, 02:10 UTC | Production миграция, source rows | backend/src/finops/promoCron.ts; backend/api/cron/normalize.ts; backend/vercel.json |
| Queue SQL | promo_delta_sources и promo_capture_jobs, RLS on, revokes to anon/authenticated | Без lease/retry/dead-letter, няма staging migration QA | supabase/migrations/20261105090000_promo_delta_queue.sql |
| Hash cache | SHA256 digest scoped retailer, URL, language, parser version; bounded DB lookup/save | Production е празен, hit rate не е измерен | scrapers/koshiyam_scrapers/promotion_hash.py; promotion_cache_db.py |
| Cascade | ≤20 candidates cheap batch, premium selective fallback, draft manual-review callback | No fully wired live worker and durable review writer | scrapers/koshiyam_scrapers/cascade_cache.py |
| Provider | AnthropicPromoParser callable съществува и поддържа HTTP POST | Не е свързан към одобрен worker с cost meter/guardrails; не се извиква автоматично | scrapers/koshiyam_scrapers/promo_provider.py |
| Source → extract → review | Описан като схема | Firecrawl async submission, verified signed webhook, raw capture, card extractor, reviewed price publication | docs/CASCADE_CACHE_2026-11-05.md |

**Конкретен merge blocker:** В current main има supabase/migrations/20261105090000_recipe_catalog_v1.sql, а PR #146 има друга миграция със **същата версия 20261105090000**. Трябва уникален timestamp, migration replay и PR rebase, преди каквото и да е сливане. Проследяване: https://github.com/beezelbutt94/App/issues/174.

**Коректен endpoint:** GET /api/cron/normalize?job=promo-delta, с CRON_SECRET; не /api/cron/promo-delta. **Unit 400/500 cache hits не означава 80% production reuse или икономия.**

### Безопасен rollout order
1. Rebase на #146 върху current main, уникален migration version; test DB rollback/forward migration, RLS проверка на grants, privacy-safe log.
2. Одобрение от owner на точните feed URLs; проверка robots.txt, terms, permission to scrape, HEAD/GET freshness, content type, redirects; sources остава enabled=false.
3. Пусни първо само HEAD→queue с промо флага изключен по default. Тествай 304, 403, 429, 405, 501 и невярно постоянен ETag; не разрешавай платено извличане при error.
4. Реализирай worker lease/retry/backoff/dead-letter, idempotent Firecrawl submission, verification на webhook, raw captured evidence и детерминистични card граници. Test with artificial failures.
5. Вържи explicit real cheap/premium adapters и manual-review writer. Проверки на per-run и daily hard cost limits, токени, requests, bytes, HTTP, premium fallbacks, manual-review rate, provider invoices; при превишаване — circuit breaker.
6. Stage в quarantine; verify original source URLs, validity dates, currency and quantities, allergen metadata and RLS; не обновявай canonical prices автоматично. Наблюдавай разход на една верига и сравни повторен capture. Използвай реален hit rate, не 80% unit fixture.
7. След owner approval активирай една разрешена верига в protected environment; наблюдавай errors, money budget, price freshness. Rollback = PROMO_DELTA_ENABLED=0 и disabled sources, stop workers, preserve audit trail; не изтривай schema или cache; старият ingestion продължава.

## Sites / workspace
Интерактивен, български, standalone control panel: https://www.magicpath.ai/files/469133326976946176. Source: ops/sites/KoShiYam.tsx и KoShiYam.css. Експорт/импорт в JSON, 10 user tests и P0/P1/P2. **Snapshot е ръчно поддържан, не live мониторинг.**


## Проверка на свежестта на цените и планираните jobs — production read-only snapshot

Дата на анализа: **2026-11-05**. Supabase project **koshiyam**. Заявка само с SELECT върху prices, products, scraper_runs; никакви изтривания, записи или старт на скрепери.

Дефиниция за valid_today към 2026-11-05: valid_from <= 2026-11-05 AND (valid_to IS NULL OR valid_to >= 2026-11-05) AND NOT quarantined. Дефиниция за observed_7d: observed_at >= 2026-10-29T00:00:00Z. И в двата случая това **не е независимо потвърждение от сайта на търговеца**, а качество и валидност на записите в базата.

| Верига | Price rows | valid_today | observed_7d | Последно observed_at (2026-11-05 UTC) |
| --- | ---: | ---: | ---: | --- |
| BILLA | 168896 | 84383 | 168896 | 06:21:11 |
| CBA | 40266 | 16122 | 32304 | 06:21:37 |
| Fantastico | 68395 | 27498 | 54968 | 06:20:20 |
| Kaufland | 82653 | 51251 | 82615 | 06:22:28 |
| Kome | 30015 | 11960 | 24038 | 06:22:03 |
| Lidl | 41475 | 16655 | 33299 | 06:20:32 |
| METRO | 13829 | 5560 | 11121 | 06:21:47 |
| Minimart | 108229 | 43308 | 86616 | 06:20:42 |
| Patsoni | 45636 | 22818 | 45636 | 06:21:01 |
| T Market | 41678 | 16735 | 33366 | 06:21:54 |

Проверено: scraper_runs има **55** записа. Последен успешен Kaufland scraper run: **2026-11-05 06:22:20 UTC** (5 успешни записи в групата за този source/chain), Kaufland KZP успешен в **06:22:06 UTC**. Последният CBA TinyFish run от **2026-11-02 21:58:54 UTC** е failed; CBA KZP има по-късен успешен run **2026-11-05 06:21:32 UTC**. Следователно не твърдим, че CBA е тотално недостъпен, но мониторингът на source-level failures е нужен. Source=KZP и source=TinyFish не доказват едно и също ниво на верифициране или специални категории.

### Workflow schedules (GitHub files verified on main)

| Файл | Job / UTC cron | Условие |
| --- | --- | --- |
| .github/workflows/scrapers.yml | Nightly prices, 0 0 * * * | Дневен; default legacy, optional tinyfish, protected env/config required |
| .github/workflows/operations-swarm.yml | 19 */4 * * * | Наблюдение на всеки 4 часа; scraping retry само ако vars + stale checks разрешат |
| .github/workflows/maintenance.yml | 17 4 * * * | Ежедневен incident collection |
| .github/workflows/maintenance.yml | 43 5 * * 1 | Понеделник model change checks |
| backend/vercel.json в PR #146 | 10 2 * * *, /api/cron/normalize?job=promo-delta | **Draft, не е включен в production**, нужен е PROMO_DELTA_ENABLED=1 и одобрени sources |

Планиран cron в YAML е конфигурация на график, не доказателство, че последният run е успешен. Freshness данните са **моментен snapshot** и следва да се обновяват при следваща проверка на date/timestamp, с нов evidence artifact. Няма доказателство за пълно покритие на Kaufland special categories: това изисква самостоятелен category → SKU → source URL → validity преглед.

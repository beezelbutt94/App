# KoShiYam Sites — доказателствен оперативен workspace

**Език:** Български. **Версия:** snapshot 2026-11-05. **Състояние:** интерактивен работен интерфейс, без production write.

Файлове: KoShiYam.tsx + KoShiYam.css. Изградени и проверени като MagicPath компонент:
- Project: https://www.magicpath.ai/files/469133326976946176
- Component: 469133332232409088
- Източник: feature branch feat/koshiyam-ops-workspace-20261105 (не е deploy към koshiyam.app).

## Девет изгледа
Общ преглед; Release gates; Вход и Android; Супермаркети; Scrapers и Cache; Качество на рецепти; 10 потребителски теста; P0/P1/P2 проблеми; PRs и доказателства.

## Взаимодействия
- Навигация, търсене и филтър по приоритет/резултат.
- 10 distinct menu/user scenarios с очаквано, действително, evidence, PASS/FAIL/BLOCKED/NOT_RUN, следваща стъпка.
- PASS/FAIL не се записва без evidence; PASS изисква реален резултат.
- Редакция и добавяне на проблеми само като tentative, без подмяна на доказани GitHub факти.
- Ръчен журнал за следващи PR, APK, CI, тестове, миграции, източници и поддръжка, с дата, SHA, HTTPS evidence и следващо действие; всички нови записи остават tentative.
- Защита на импортите: импортиран JSON **не може** да замени първоначалните source-backed P0/P1/P2 факти или да маркира нова находка като confirmed; външните линкове се приемат само с HTTPS.
- Експорт на всички тестове към CSV с UTF-8 BOM, пълен JSON експорт и JSON импорт с ограничаване на файл/тип.
- Browser localStorage persistence: koshiyam-sites-workspace-v1. Журналът също се пренася при JSON импорт/експорт; предишните version=1 snapshots без журнал се приемат. Не се синхронизира между устройства; нужен е JSON transfer.

## Модел на доказателството
Статуси: confirmed (потвърден с посочен източник); missing (липсва текущо доказателство); failed (конкретен failed/conflict); blocked (има блокираща зависимост); tentative (има код/сигнал, не е end-to-end проверен). Owner-only е отделно атрибут за достъп/одобрение, не „успешен“ статус.

Никога не смесвай code CI success, подписан кандидат, accepted release и production publish.

## Интеграционна политика
- UI е основан на проверен snapshot от 2026-11-05, **не на live API polling**.
- Няма записване в Supabase/GitHub/Todoist, няма секрети, няма извикване на платен scraper.
- За бъдеща production интеграция: read-only server-side BFF endpoints с подписано provenance за CI, database aggregations и issue events; RLS + founder RBAC за writes, аудит и owner approval; никакви service-role credentials във frontend.
- Без auto-merge, APK publication, price changes и съхраняване на PII чрез този dashboard.

## Reusable шаблон
1. Импортирай предишен JSON snapshot.
2. Обнови посочените evidence URL, commit SHA, датата и source evidence след контролирана проверка.
3. Изпълни 10 user tests. Записвай actual и evidence; не маркирай за преминали без доказателства.
4. Експортирай JSON + CSV към PR/QA dossier; собственикът приема отделно release candidate.
5. При нов PR или APK запази стария snapshot и създай нов, не презаписвай исторически резултати.

Подробна матрица: docs/audit/KOSHIYAM_SITES_RELEASE_EVIDENCE_2026-11-05.md

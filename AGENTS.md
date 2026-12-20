# KoShiYam engineering guide

Work from the agreed revision of beezelbutt94/App. Keep the existing web, Android and API contracts aligned. Do not invent a feature, route, table, or publishing path. Record incomplete targets and obtain a decision before expanding scope. Never store credentials, user data or real backups in Git.

## Layout and local checks

- web is the Next.js PWA and founder dashboard. Read web/AGENTS.md. Run npm ci, npm run typecheck, npm test and npm run build in web. The same build serves both hosts.
- backend contains the Vercel functions in api and business logic in src. Use Node 24, npm ci, npm run typecheck, npm test and npm run build in backend. Use npx tsx scripts/stage-recipe-catalog.ts without credential variables for the seed dry run.
- scrapers contains the Python 3.12 workers. In a virtual environment in scrapers run pip install -e '.[dev]', ruff check koshiyam_scrapers tests tools and pytest -q. For a read-only official feed check run python -m koshiyam_scrapers.run --kzp-only --dry-run. Never test writes on a production connection.
- supabase/migrations, supabase/tests and supabase/functions own PostgreSQL, RLS tests and Edge handlers. Follow the database job in .github/workflows/ci.yml on disposable PostGIS 17 only. Test clean replay, deferred catalogue recovery, authenticated isolation and synthetic restore. Check ops/migrations/check_history_alignment.py before proposing a rollout. Do not mark missing versions applied or replay the full history over a live project.
- android is the existing Kotlin client. Use JDK 17 or a compatible Gradle JDK and the Android SDK. In android run ./gradlew :app:testDebugUnitTest :app:assembleDebug --no-daemon and ./gradlew :app:testReleaseUnitTest :app:lintRelease :app:assembleRelease --no-daemon. Follow docs/APK_PUBLICATION.md for device testing. Building does not authorize distribution.
- .github/workflows owns CI, operations and scheduled ingestion. Run python3 -m unittest discover -s .github/scripts and python3 .github/scripts/check-secrets.py from the root. Preserve every gate.

## Release invariants

Use an isolated QA project and matching API and web origins. Confirm sign-in, session renewal, account switch, logout, offline access, swap and shopping edits with two QA users. Require founder denial for normal accounts. Keep unreviewed allergens blocked and uncertain prices identified. Never enable billing from stale client text. Preserve webhook signature checks and replay handling. Use only supported admin actions for editorial changes. No production migrations, releases, DNS changes, automatic publication, cost increases or APK publication without owner authorization.

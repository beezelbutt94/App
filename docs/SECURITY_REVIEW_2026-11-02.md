# Security and system review — 2 November 2026

Scope: `beezelbutt94/App`, its Android app, Vercel API/website and Supabase project
`vrmcostsvticqtyqycky`. Base44 is a separate project and was not changed.
Observations below are a point-in-time review, not evidence that the system has never been breached.

## Security fixes prepared in this change

1. **High: signup bypassed proof of email ownership.** The public API used the administrative
   `createUser` method with `email_confirm: true`. On an existing unconfirmed account it could
   replace the password and mark the address confirmed. The code explicitly described this as
   a mail-quota workaround; this review found no evidence establishing malicious intent.
   Signup now uses Supabase's normal public Auth endpoint with the public anon key on an isolated
   client. It never administratively confirms an email or updates an existing account's password.
   Existing-account responses preserve account-enumeration protection. Mail failures and rate
   limits return failures rather than a successful registration result.
2. **Admin authorization strengthened.** Every dashboard page and server action already calls
   `requireAdmin`. It now requires an explicit `app_admins` grant for the verified user's immutable
   ID, in addition to the existing confirmed-email allowlist. Auth or grant lookup failures deny access.
   The proxy's email gate remains an initial filter; it is not the final authorization decision.
3. **Android confirmation flow restored.** Registration displays the existing BG/EN check-email
   message. It does not immediately attempt sign-in or write consent rows without a session.
   Normal sign-in records the accepted legal documents after authentication.

These are source changes until this PR is merged and deployed. Native screen changes also require
a release APK signed with the original signing key. The currently downloadable APK remains 1.3.9/code 13.
An old APK will receive an email-not-confirmed sign-in error after registration against the fixed API;
the server must not weaken verification to retain its old immediate-login behavior.

## Live registration email evidence

- Public Supabase Auth settings: email signup enabled, `mailer_autoconfirm: false`.
- Controlled signup to an owner-inbox Gmail tag at 02:36:38 UTC returned a pending user and
  `confirmation_sent_at`; its confirmation email arrived in the inbox at the same timestamp.
  The test account subsequently became confirmed at 02:43:51 UTC.
- A second tagged signup at 02:47:31 UTC explicitly requested `koshiyam://auth` as the redirect.
  Its email arrived at 02:47:32 UTC, but **both email links used `http://localhost:3000`**.
  The requested app redirect is therefore not effective in the live configuration.
- Both controlled test accounts were removed after the check; the two pre-existing accounts were preserved.
- Delivery to the project owner's mailbox is demonstrated. Delivery to arbitrary external users,
  custom SMTP configuration, sender-domain authentication and production-volume quotas are not verified.
  The emails currently use Supabase's shared sender.
- Required configuration: set a real production Site URL in Supabase Auth → URL Configuration,
  allow `koshiyam://auth` for the Android confirmation return, and configure production SMTP.
  Retest with an external recipient and inspect the actual link destination after saving settings.
  Domain purchase is unnecessary; the existing domain can supply the sender DNS records.

## Evidence collected

| Check | Result |
| --- | --- |
| Live public tables without RLS | None |
| Live storage buckets | None |
| Live administrators | One existing owner grant; no additional administrator |
| Profile protected-column permissions | Authenticated users can update display name/locale; cannot update billing IDs, quota or trial status |
| Sensitive RPC grants | anon/authenticated cannot execute billing-secret read/write, auth-user lookup, admin-grant lookup, trial-claim or normalization queue RPCs |
| Anonymous API probes | All seven authenticated mutation endpoints and normalization cron rejected with 401 |
| Anonymous data probes | Profiles, menus and subscriptions returned zero visible rows; admin grants and support tickets denied access |
| API health | HTTP 200; 100 recipe library available; all chain price feeds stale; AI Gateway reports no credit |
| Recent Vercel errors | No error/fatal groups returned in the inspected 30-minute window |
| Repository secret scanner | Zero findings in tracked source |
| Git history secret patterns | 138 reachable commits, 891 blobs below 2 MB scanned; six candidates all reviewed as fixtures/example placeholders |
| History exclusions | 15 large blobs, including APK artifacts, not scanned by that text-pattern pass |
| Dependency audits | Backend and website: zero known vulnerabilities at audit time |
| Source boundaries | Authenticated API handlers verify identity; swap loads an owned menu; Stripe verifies webhook signatures before processing; Android disables cleartext traffic and backup |

Supabase's seven “RLS enabled, no policy” notices are expected for service-only tables: no client
policy means default denial. Nine authenticated SECURITY DEFINER notices cover household/self-service
RPCs; their reviewed definitions bind access to `auth.uid()` or household membership. They were not
made public to silence warnings.

## Remaining security and operational work

- **Rotate the database password exposed in chat**, then update every deployment/Actions consumer
  and verify ingestion. No credential values were copied into this report or committed. Rotation
  has not been performed: secret-management write permissions and the complete consumer inventory
  are unavailable, and an uncoordinated change would break production jobs.
- [Leaked-password protection is disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
  Enable it if supported by the current plan; no paid plan change was authorized or made.
- Main protection remains unapplied. The prepared ruleset is in `docs/github/main-ruleset.json`;
  private-repository plan/administration limitations prevented activation.
- GitHub Dependabot-alert API, webhook inventory and workflow-permission inspection returned 403.
  Package audits are clean, but closing the GitHub alerts and checking account-level access need
  sufficient permissions. Only the owner appeared in the accessible collaborator inventory.
- The scheduled maintenance agent can read untrusted runtime incident text and open PRs with a
  write-scoped token. Its prompt forbids following incident instructions and merging; those prompt
  constraints are not a substitute for branch protection or independent review. Actions use major
  version tags rather than immutable commit pins; supply-chain hardening remains a follow-up.
- Signup's existing database rate limiter counts then inserts, so concurrent attempts can exceed
  its threshold. Supabase's Auth limits still apply. An atomic limiter needs a separately reviewed
  migration; it is not claimed fixed here.
- Production `sold_by_weight` columns remain missing and remote migration versions differ from
  repository filenames. Reconcile the ledger before applying/replaying migrations; do not rename
  old migrations blindly. Price ingestion and fresh-price coverage remain blocked by this work.
- There is no signed-APK release pipeline. Debug artifacts and website deployment do not replace
  the checked-in signed download. The original signing key is required for an installable update.
- GoDaddy's current tab URL is visible as ambient context, but no GoDaddy connector or Browser
  control tool is exposed. Registrar access, delegate permissions, DNS, account sessions, MFA and
  registration changes could not be audited or modified. No separate agent identity was created.
- Vercel Hobby log retention and the available Supabase log window limit retrospective incident
  investigation. No complete historical access, account-session or forensic host-image audit was
  possible. This review found an unsafe signup path, not proof of an intrusion or a clean bill of health.

## Validation

The new transport-level signup tests first failed against the old administrative signup path, then
passed against the public confirmation flow. They verify the endpoint, public key, metadata, absence
of administrative confirmation, no pending-account recovery mutation, and mail failure handling.
Dashboard tests verify grant lookup by user ID and denial on missing grants, failed lookups,
anonymous/unconfirmed users and failed session verification.

Local backend typecheck and 160 tests pass; website's 17 tests and production build pass;
scraper lint and 95 tests pass (3 skipped); both npm audits report zero vulnerabilities.
Android validation must also pass in CI: the local Gradle bootstrap could not reach its distribution
server. See the PR checks for final integrated build results.

## Follow-up review after PRs #35–#37

Reviewed `84981af`, `e40586d` and `2bade99`, the three later changes merged into main.
The original approval for PR #34 covered `8445638`; subsequent integration changes its head, so
the old approval cannot be used to merge the revised commit.

Findings and fixes:

- **Build regression when combining the changes:** PR #36 removed `serviceClient` from the website,
  while PR #34 imported it for the admin grant check. Typechecking the combined code reproduced
  TS2305. The grant check now calls the existing `am_i_admin()` RPC with the verified session.
  Live SQL inspection confirmed it binds to `auth.uid()`, allows authenticated execution, and
  denies anonymous execution. Backend-only service credentials remain in the backend.
- **Banned administrator access:** the new backend authorization refreshed account details but
  ignored `banned_until`, allowing a previously issued JWT to authorize a currently banned admin.
  A failing regression test reproduced this; the check now denies a future ban timestamp. Existing
  email, grant and token checks remain, and expired bans do not permanently lock out administrators.
- **Callback cookie loss:** PR #35 set cookies on its successful redirect but discarded them when
  session verification failed or the authenticated account was denied admin access. Both paths
  failed regression tests. Every final callback redirect now propagates the cookie changes,
  including verifier cleanup, and has `Cache-Control: no-store`.
- **Documentation:** the updated website README still instructed developers to add a service-role
  key. That obsolete instruction was removed.

Deployment findings remain unresolved by source changes alone:

- The custom API alias still points to READY deployment `dpl_E6vZMfdKHueg5Vskk212AbNB3zti`
  at main commit `84981af` (PR #35). No private dashboard data leaked in the read-only check:
  `/api/health?admin=dashboard` returned the older public health object, not dashboard metrics.
  The new website expects dashboard metrics and cannot work correctly with that old API response.
- PR #36 production deployment `dpl_FKyzFrm3fK86jwLdKVwzrCbWNgn4` failed with
  `exceeded_serverless_functions_per_deployment`. PR #37 consolidates the routes to at most 12
  entrypoints, and its function-count regression passes locally.
- PR #37's Vercel checks report **“Deployment rate limited — retry in 24 hours.”** Its GitHub CI
  jobs passed, but this is not a successful production deployment. Its CodeRabbit check was
  cancelled because the PR was closed, not completed as a review. No paid upgrade or protection
  bypass was attempted.
- The live Google provider remains disabled. The new website's capability endpoint reports this,
  and its error callback correctly redirects with a stable error code. Password login is still
  available; Google configuration has not been silently enabled.
- No signed-APK auto-publisher exists in the inspected remote branch named
  `fix/apk-auto-publish-google-auth-20261102`; it has no unique changes relative to main.
  The separately unmerged `6851827` contains a market-roadmap document, not application fixes.
- Live `sold_by_weight` columns are still absent and prices were last observed on 28 October.

One proposed live POST probe was rejected by automatic approval review because it could resolve
a production error record. It was not retried. Live follow-up probes used GET only; local tests
exercise unauthenticated admin mutation denial without changing production data.

Follow-up local validation: 174 backend tests and typecheck, 24 website tests and production build,
and both dependency audits pass. New authorization/callback tests first reproduced the regressions.
Fresh GitHub checks are required for the revised branch; a previous green head is not sufficient.

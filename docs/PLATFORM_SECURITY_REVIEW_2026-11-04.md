# Platform security review — 4 November 2026

Scope: KoShiYam (`beezelbutt94/App`, Supabase `vrmcostsvticqtyqycky`, the two KoShiYam Vercel
projects and their domains). Base44 and Railway's StudioForge project are separate and were not modified.
This is an evidence-backed configuration/code review, not a forensic declaration that no breach occurred.

## Changes applied and verified

- Production Vercel TinyFish, Anthropic and cron secrets no longer target preview deployments. The database
  service key and Stripe key already target production only. Environment metadata was re-read after changes.
- Fork protection, private source and protected source-map settings were submitted to both KoShiYam projects;
  the connector's compact read response does not expose all three fields, so their independent verification
  remains incomplete. Existing deployment SSO protection remains enabled.
- Both new board/store-match migrations were applied to the hosted Supabase project. The numerical audit
  returns EUR 2.81 / BGN reference 5.50 for the rounding regression. Authenticated/mobile roles cannot read
  the board queue or query sessions; the scraper cannot write the board; the API can call store matching.
- A fresh paired `BOARD_BRIDGE_SECRET` was configured as a sensitive production-only variable in the API
  and website. Its value is absent from source, artifacts and this report. Future deployments receive it.
- New source requires current confirmed/unbanned administrator identity, an immutable database grant,
  active session, timestamped HMAC bound to method/path/JWT/body, and an unreplayed nonce. Admin models
  cannot be accessed with a mobile JWT alone. The website has no Supabase service-role or Stripe key.
- Provider/DB error strings and structured contexts are redacted in the new logger. Model prompts contain
  no credentials and no tools; TinyFish gets public-food searches, not household or payment profiles.

## Live read-only evidence

The inspected aggregates returned: one `app_admins` grant; zero public heap/partitioned tables without RLS;
zero anonymous-executable SECURITY DEFINER functions; zero credential-pattern candidates in the inspected
`app_errors` message/context fields. The scraper cannot SELECT profiles, and authenticated clients cannot
TRUNCATE profiles. These checks do not inspect every historical infrastructure log or establish breach absence.

Supabase's security advisor reports nine intentionally client-callable SECURITY DEFINER functions and
nine informational RLS-without-policy notices. The inspected callable functions bind operations to `auth.uid()`
(self subscription/admin status, household invites/membership and own request counters). Removing those
legitimate grants or adding broad policies to clear notices would break isolation. New board tables deliberately
have no client policies/grants. Leaked-password protection remains disabled and needs hosted Auth settings access.

## Confirmed unresolved boundaries

1. **GitHub main is unprotected.** API writes return 403 (integration permission). The authenticated TinyFish
   browser reached GitHub sudo re-authentication and could not save the rule. The owner authorized a secure
   sign-in session; completion is pending. The intended rule requires PRs, current successful core checks,
   conversation resolution, enforcement for admins and forbids force pushes/deletions.
2. **High-privilege repository secrets remain.** The read-only settings inspection found repository secrets
   `ANTHROPIC_API_KEY`, `DATABASE_URL`, `STRIPE_SECRET_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Protect main,
   move privileged consumers to reviewed environments/scoped credentials, then remove unused global copies
   and coordinate rotation. A workflow with repository write authority is still a cross-platform risk.
3. **Database owner password was disclosed in chat.** Coordinated rotation and dependent-secret verification
   remain necessary. No credential value is repeated here. Do not blindly rotate Supabase JWT signing secrets:
   that can invalidate installed APK public keys/sessions. Use the supported hosted credential process.
4. **Legacy scraper/provider capability removed.** After the dedicated Actions key authenticated, migration
   `20261104152337_isolate_scraper_provider_credentials.sql` revoked the ingestion role's `scraper_secret`
   EXECUTE privilege. Hosted checks confirm false provider-secret access, false Vault schema usage, false profile
   reads and retained price INSERT. The Vault value and unrelated owner/server consumers were preserved. Source
   removes the RPC/direct-Vault fallbacks; the existing job already supplies its own key. Actual Actions DB identity
   still needs the read-only configuration check; do not infer it from role existence alone.
5. **Ingestion cutover is gated by provider rejection.** The key is present and four main dry-run starts returned
   HTTP 200; TinyFish then rejected all four extraction runs under its usage policy. No writes occurred. Keep
   legacy ingestion active pending provider resolution. GOOGLE_MAPS_API_KEY remains unverified/previously absent.
   A new configuration-only manual check verifies the restricted database role/schema without paid provider calls.
6. **Auth remains a live failure.** A correctly shaped invalid verification link still redirects to
   `http://localhost:3000`; Google provider is disabled. Email confirmation is required, but a fresh mailbox
   delivery/confirmation run is not established. Hosted Auth configuration is not writable through these MCP tools.
7. **Existing immutable previews retain earlier secret snapshots.** Narrowing targets affects future deployments;
   old copies require access restriction/removal and coordinated provider-key rotation.
8. **Google Cloud ownership is ambiguous.** The authenticated profile exposes only the generically named project
   `vertical-airway-478800-k9`; no clearly attributable KoShiYam project/client was established. No unrelated
   OAuth clients, billing or account settings were modified.

The API still requires privileged database/billing credentials for existing server operations. A compromise of
that runtime or of the Supabase owner cannot be promised harmless to every connected service. Stronger isolation
requires separate scoped runtime identities and a coordinated secret migration; those account-level prerequisites
are recorded rather than represented as completed.

## Release and verification boundary

The website still serves signed 1.3.9/code 13, SHA-256
`f6ec0359a56802d9e09db8d72a763ba417e976480f67f0121ac9247b540177e0`.
No public binary, Stripe charge/refund, user deletion or unrelated platform data was changed. Native install/upgrade,
SMTP, Google login, real billing and the exact signed release acceptance remain separate unresolved checks.
See [EXPERT_BOARD.md](EXPERT_BOARD.md), [PLANNER_QUALITY.md](PLANNER_QUALITY.md) and the system-test report.

## Subsequent platform verification

PR #86 is merged. Main CI 41849536009 now passes all quality jobs and signed publishing. Google provider is
enabled, though confirmation errors still redirect to localhost and end-to-end login/mailbox acceptance is open.
Main ruleset 26540141 is Active with nine required GitHub Actions contexts, strict up-to-date PR/conversation
requirements, no bypass actors and force-push/deletion blocks. Effective rules were read through the GitHub API
after correcting accidental extra creation/update restrictions. PR #90's blocked state demonstrates that its
failed acceptance gate is not bypassed. The initial access/billing observations above are historical.

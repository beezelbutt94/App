# Platform validation continuation — 4 November 2026

Source implementation PR #86 was merged by the owner at 3e435404fcb82d7d0ec6337087bf051d133a9586.
Canonical main CI [41849536009](https://github.com/beezelbutt94/App/actions/runs/41849536009), source
328da40, passes 292 backend, 37 web, 122 DB-backed scraper tests, database permission suites, Android
debug/release/lint/minified checks and signed publishing. Earlier billing/startup failures are resolved.

## Confirmed security controls

- [Main ruleset 26540141](https://github.com/beezelbutt94/App/settings/rules/26540141) is Active, targets only
  main, requires nine GitHub Actions checks with their expected integration, up-to-date PRs, stale-review dismissal
  and conversation resolution, and has no bypass actors. Force pushes and deletion are blocked. API inspection
  caught accidental extra creation/update restrictions from browser automation; those were removed and the
  final effective rules independently re-read. PR #90 is BLOCKED by its unapproved release gate.
- Migration 20261104152337 is applied live. The ingestion role cannot execute the provider-secret helper,
  use Vault or read profiles, while price INSERT remains allowed. No Vault value or unrelated server grant
  was removed. Source removes the RPC/direct-Vault fallbacks in every mode.
- Read-only Actions [41857992002](https://github.com/beezelbutt94/App/actions/runs/41857992002) verifies the
  actual database secret's restricted identity and schema, without writes or provider calls. PR #92's complete
  DB suite passes all 138 scraper tests and the strengthened Shield checks; local Ruff and workflow checks pass.
- Seven live anonymous/publishable-key denial checks pass: admin board/read/draft, admin dashboard, store match,
  board cron and board table reject access. Profiles returns HTTP 200 with zero rows under RLS; an empty denied
  result is not a data leak. These do not replace authenticated user/device acceptance.

## Remaining provider, authentication and release gates

TinyFish's dedicated key authenticates and starts requests. Main dry run
[41851137099](https://github.com/beezelbutt94/App/actions/runs/41851137099) then receives usage-policy rejections
for all four extractions. The nightly provider stays legacy; no policy bypass is attempted. A real robots.txt
403 exposed a separate permission-handling bug: denied/unavailable checks now block crawling, while explicit
404/410 keeps public access available. Ten regressions pass; seven detected the previous defect.

Ordinary live HTTP checks pass 20/20. Google provider is enabled, but verification error links still redirect
to localhost. Secure Supabase dashboard setup is awaiting the owner's saved project session. Fresh mailbox,
completed Google sign-in and physical-device acceptance remain open. Leaked-password protection remains
[disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
Coordinated owner-password/provider-key rotation and privileged repository-secret scoping remain incomplete;
these bounded checks do not establish that a breach never occurred or that an owner/runtime compromise is harmless.

[APK candidate PR #90](https://github.com/beezelbutt94/App/pull/90) contains 1.4.0+243.328da40 / code 100243,
source 328da40, SHA-256 a261a67fa1499ecfb26a55421ad3e3b02ce21c5e29b874e8dc450ddde3e70554, size 8,001,363 bytes.
Its official SDK signature/manifest check passes with the original certificate; separately downloaded bytes
match that verified metadata. The public download remains 1.3.9/code 13. Publication correctly fails with
“Release has not been approved”. No acceptance record was fabricated. The 13 gates need genuine evidence;
any subsequent source change requires a new candidate before final release acceptance.

Raw logs and status snapshots are in /workspace/koshiyam-system-check-20261103 alongside the earlier source-pinned
system report. Launch remains HOLD.

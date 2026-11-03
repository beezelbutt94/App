# Final APK acceptance runbook

The controlling scope is [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md). Current status is **HOLD**.
Use the final signed release APK, never the debug Actions artifact or an unsigned compilation output.
No gate may be skipped to meet a date. Real-device QA and live financial actions require real evidence;
unit tests and screenshots alone are not substitutes.

## Gate map

| Record gate | Mandatory evidence |
|---|---|
| `automated_tests` | Exact main source CI: backend, web, Android, database, scrapers, secrets, apk-download and release-quality successful |
| `release_build` | Signed release unit/lint/minified build, package, supported SDKs, certificate, version, APK size/hash and private mapping-file custody |
| `install_and_upgrade` | Fresh install, update over current website APK without data loss, relaunch; physical devices and OS recorded |
| `authentication` | Email confirmation/reset, Google, expiry, logout, invalid callbacks, admin/user separation |
| `onboarding` | Household/diet/allergy/budget/date/store/location/locale permutations and interrupted onboarding |
| `menus_and_safety` | Full plan, swaps, budget arithmetic, restrictions, child/mixed diets, pantry, valid-price and fallback cases |
| `shopping_and_offline` | Shopping checks offline/restart/reconnect, household concurrency and membership revocation |
| `billing` | Sandbox lifecycle/replay/failure tests and explicitly authorized live account/charge/refund smoke evidence if billing remains enabled |
| `privacy_and_deletion` | Consent, opt-out, account deletion, session/membership revocation and subscription consequences |
| `security` | Auth/RLS/RPC/dependencies/secrets review, resolved blocking findings and branch/release protection |
| `data_and_operations` | Feed coverage/degradation, measured performance, quotas/spend controls, monitoring/support and isolated recovery test |
| `delivery_and_legal` | Advertised HTTPS URLs return exact bytes/metadata; version endpoint and approved BG/EN legal/contact/billing disclosures |
| `pilot_approval` | Named owner approves this exact artifact and cohort after all gates, with expansion/incident criteria |

For each gate record tester, ISO timestamp with timezone and durable evidence URLs. Keep detailed logs and
reports in private, access-controlled storage; reference them using `https://...` or `artifact://...` links.
No real payment details, credentials, session tokens or sensitive household data belong in the JSON record.
This record is evidence bookkeeping, not a substitute for the testing it references.

## Device and functional test matrix

Record one row per device/case/result. Include APK hash, source, API/web deployment SHAs, device/OS,
network conditions, account role, expected result, actual result, evidence, severity and issue/retest link.

1. Install from actual browser download, inspect file and signature, fresh launch, permissions denied.
2. Install over legacy 1.3.9/code 13 with existing preferences/menu/shopping data; no uninstall workaround.
3. Background/kill/reopen, device restart, low memory, small screen, large fonts, locale changes and accessibility.
4. External email signup; unconfirmed sign-in denied; confirm deep link; expired/reused link; reset password.
5. Google success, cancellation, disabled provider/network error; expired access token, refresh and logout.
6. Normal user direct admin request denied; approved admin dashboard/action succeeds; revoked user denied.
7. Onboarding min/max household, children, mixed diets, all declared allergens, exclusions and budget/date bounds.
8. Location denied/off/approximate, city selection, no stores/results, unsupported area and unavailable prices.
9. Full realistic week generation, impossible budget, high-protein scenario, diet/allergy combinations and child safety.
10. Independently check ingredient quantities, pack rounding, sold-by-weight, pantry, leftovers, loyalty and totals.
11. Swap for taste/difficulty/cost; repeated taps, failed requests and interrupted/resumed plans; restrictions persist.
12. Expired prices, partial-chain failure, missing ingredients, baseline labels and AI provider failure/no credit.
13. Shopping tick online/offline, restart offline, reconnect, concurrent household member changes and revoked invite.
14. Pantry scan camera denied/network failure/unknown barcode and removal of pantry items.
15. Trial/duplicate account/device/card, successful charge, 3DS, decline, webhook duplicate/delay/reorder and renewal.
16. Cancel during trial, refund within/beyond 48 hours, portal plan change, failed renewal and entitlement recovery.
17. Account deletion with/without subscription, repeated request, old token access, household data and retention.
18. Crash opt-out/opt-in, issue reporting/redaction, monitoring alert and support delivery; isolated restore.
19. Concurrent pilot workload, startup/menu/network latency and retries against predefined measured thresholds.
20. Final browser download and hash from every advertised host; `/api/version`; legal/help links; signed update retry.

## Automated run

CI runs the repository's complete existing test jobs plus release unit tests, release lint and minified
compilation. Only the protected main signing job can produce the signed replacement. The release-quality
job may compile an unsigned internal file when signing is absent; it uploads no APK and certifies no release.
Never suppress a blocking lint result, weaken assertions or remove a valid test merely to get green.

After signing, preserve the candidate in its normal APK publication PR. Do not merge that PR until the
acceptance record matches it. The PR may initially fail `apk-download`; that is expected while QA is pending.
Make no app/backend/workflow changes in the publication PR after testing. Fix code on the source branch,
then build and test a new candidate. Documentation and the acceptance record can be completed without
pretending the tested binary was rebuilt from their later commit.

## Record and verification

`docs/release/acceptance.json` starts with `status: not_ready`, no candidate and all gates pending.
After real tests, populate `candidate` from the proposed APK's `web/public/download/koshiyam.json`:
`sourceCommit`, `sourceRun`, `sha256`, `versionCode`, `versionName`, `certificateSha256`.
Fill every gate with `status: passed`, `testedBy`, `testedAt`, and nonempty `evidence` links. Add named
`approval.approvedBy` and `approvedAt` after the tests and set status to `approved` only after owner approval.
Final evidence must be within 72 hours of the release decision; refresh environmental checks after changes.

With Java 17 and `ANDROID_BUILD_TOOLS` set to Android Build Tools 35.0.0:

```sh
python3 .github/scripts/apk-publication.py check
python3 .github/scripts/release-acceptance.py --verify-source --verify-ci
```

The second command needs a read-only Actions token in `GH_TOKEN`; do not echo it. It validates actual APK
bytes, record/source/run agreement, all gates, tester/evidence/timestamps, approval sequence, unchanged
code since the built source, and successful required jobs in that exact main CI run. Signature/manifest
verification is mandatory in the first command and in CI. A fabricated record can never be considered
real QA evidence; reviewer and branch-protection controls are mandatory.

After publication and production readiness:

```sh
python3 .github/scripts/apk-publication.py live --base-url https://koshiyam-web.vercel.app
python3 .github/scripts/apk-publication.py live --base-url https://admin.viraltrending.online
python3 .github/scripts/apk-publication.py live --base-url https://viraltrending.online
```

Keep the final verification report and release decision with the accepted artifact. A failed domain,
HTML/login response, hash mismatch, untested rebuild, missing signing key, failing required CI job or
unresolved critical defect leaves the decision **HOLD**. Launch timing follows evidence, not a promised date.

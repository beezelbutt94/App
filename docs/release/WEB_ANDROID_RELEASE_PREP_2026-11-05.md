# KoShiYam web + Android public update: release preparation (2026-11-05)

**Decision: CONDITIONAL HOLD. Prepare candidates; public promotion requires critical checks.**

Target: update `koshiyam.app`, `api.koshiyam.app` and the Android APK distributed by the website **after integration and verification of critical safety checks**. Do not promote a Vercel deployment, replace the served APK, change public aliases, or make an unreviewed feature available to customers.

## Candidate scope and integration

- [ ] Integrate reviewed grocery units/pack rounding changes and zero-waste analysis (PR #144 is currently a read-only Draft; not a user-visible feature).
- [ ] Implement the web and Jetpack Compose presentation for ingredient reuse, pack leftovers, verified prices and offline shopping; confirm API contract and feature flags.
- [ ] Review pending PRs independently, resolve conflicts and confirm CI, security and production impact; no blanket merges.
- [ ] Confirm Google login and admin RBAC on both web and Android, including founder access without granting admin rights to ordinary users.
- [ ] Verify realistic weekly menus, household scaling, allergy exclusions, price freshness, substitutions, and offline recovery.
- [ ] Preserve the existing app package name, signing certificate and upgrade path; do not ship a debug or differently signed APK.

## Release invariants

1. The existing acceptance record remains not_ready until supported by evidence. Noncritical checks may be deferred in a separately documented candidate decision; never falsify gate status.
2. CI green is not enough. Capture the actual SHA, environment, device/OS, test account type, tester, timestamp and links for each acceptance gate.
3. Keep the current production aliases and APK unchanged during preparation; verify all automatic deployment paths (Git integration, GitHub Actions, Vercel, external CI, and APK publisher).
4. Use a protected preview and private signed APK for final acceptance. Validate signed APK certificate continuity and strictly increasing `versionCode`; update `android/app/build.gradle.kts`, `backend/src/version.ts`, `web/lib/download.ts`, and `web/public/download/koshiyam.apk` **together only in the approved release candidate**.
5. Before public rollout, verify rollback of web/API and retention of the previous signed APK; do not replace APK on the live domain until signed upgrade tests pass.
6. After approval, deploy the exact tested web/API commit and signed APK, verify login/admin, downloads, install/upgrade, menus, grocery, offline, billing, privacy and errors; rollback if a P0 regression occurs.

## Mandatory evidence matrix

| Gate ID | Required evidence |
| --- | --- |
| automated_tests | All backend/web/Android/scraper CI and dependency/security checks for exact candidate SHA |
| release_build | Signed release APK, signer/certificate, version, hash, reproducible artifact and web/API build IDs |
| install_and_upgrade | Real-device clean install and upgrade from currently served 1.3.9/code 13 with preserved data |
| authentication | Email + Google sign-in on Android and web, token expiry/logout and founder RBAC |
| onboarding | Household, allergies, budget, store selection and validation on both clients |
| menus_and_safety | 10 diverse menu scenarios, strict allergen checks, nutrition, portions, sensible recipes |
| shopping_and_offline | Realistic quantities, prices with sources, offline edits, sync and conflicts |
| billing | Stripe checkout, webhook retries/idempotency, cancellation, refund and entitlement changes |
| privacy_and_deletion | Consent, deletion and cross-account isolation checks |
| security | RLS, access controls, secrets, dependency and release integrity checks |
| data_and_operations | Freshness, ingestion errors, monitoring, cost controls and recovery |
| delivery_and_legal | Public site routing, legal content, signed APK download and upgrade integrity |
| pilot_approval | Owner explicitly accepts the exact release candidate and evidence |

## Release sequence

1. Finish integration in feature branches, with Draft PRs until reviewed.
2. Build a candidate and test on protected previews and a private signed APK.
3. Record evidence for every critical gate and explicitly document deferred noncritical risks; never mark untested gates passed.
4. Verify the exact candidate against critical gates before promotion; keep rollback ready.
5. Run production smoke tests and retain rollback capability.

**Current state:** preparation only; zero public release actions authorized by this document.

## Updated risk-based release rule (2026-11-05)

The blanket requirement for all 13 gates to pass is removed. Critical evidence is required for automated_tests, release_build, authentication, menus_and_safety, security, privacy_and_deletion, and delivery_and_legal. For Android APK changes, install_and_upgrade and shopping_and_offline are also mandatory. For web changes, shopping_and_offline is mandatory if shopping or sync is affected. Onboarding, billing, and data_and_operations become mandatory when the release changes or enables those functions; otherwise they can be deferred with documented risks. pilot_approval is recommended, not universally mandatory.

Do not publish an APK with unverified signing certificate continuity or upgrade safety. Do not expose known broken Google login, allergen checks, or unrealistic purchase quantities. Web-only releases do not require Android gates if no APK/version policy changes. Feature flags can isolate optional incomplete work. Pending checks are not passed checks. No public deployment is authorized merely by changing this policy.

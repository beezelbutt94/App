# KoShiYam launch checklist and delivery record

Updated: 3 November 2026, Europe/Sofia. First launch: **small Android APK pilot, then public launch**.
Owner requirement: complete the full test run, finalize the release build, and accept only a working,
production-quality signed APK before any launch. Current decision: **HOLD — no APK accepted for launch**.

This is the controlling launch checklist. Historical `PROGRESS.md` and `SETUP.md` contain useful context
but also old counts, completed blockers, optional ideas and outdated instructions. Do not mark this
checklist complete from those historical claims. Do not add features to the release while a blocking
defect remains. A passed build is one part of acceptance, not acceptance itself.

Status: DONE = directly verified; IMPLEMENTED = code exists but the final user flow is not accepted;
OPEN = work remains; BLOCKED = an identified prerequisite is unavailable; LATER = outside this pilot.
P0 blocks the pilot; P1 must close before public expansion; P2 is a later improvement. A defect affecting
safety, access control, money, privacy or data loss is P0 regardless of its original classification.

## 1. Current evidence and work already completed

| Area | Completed work | Evidence and remaining qualification |
|---|---|---|
| Source integration | Admin/auth hardening PR #34, scraper database fix PR #38, APK publication/download fix PR #39 are merged | Current audited main `1ae5a59ae8cf86d64930d179f27fc6e8fdb01737`; no open PRs at audit start |
| Automated backend checks | Type checking, dependency audit and 174 tests across 33 test files passed | Main CI [41549991013](https://github.com/beezelbutt94/App/actions/runs/41549991013); covers planning, safety, budgets, auth and billing logic; not proof of live payments |
| Automated web checks | 25 tests across four test files, production build and TypeScript passed | Same main CI run; includes admin routing/auth tests |
| Android development build | Debug unit tests and debug APK build passed | Same CI; debug APK is not an acceptable launch artifact |
| Database / scrapers / repository | Clean-database migrations, household access tests, scraper writes, scraper checks and secret scanning passed | Seven core jobs passed. Overall CI failed in signed publication, not these tests |
| Production website and API | Both deployed and READY on current audited main | Web `dpl_6bnRNMTitczHKwzEaiyTAptdGimL`; API `dpl_3PKqMDSWrPjV8qR2yQfHR4FD4NqR` |
| Download routing | Admin hostname now returns the real APK, HTTP 200, APK MIME and attachment disposition | Re-downloaded after merge: 8,033,046 bytes; hash below; previous redirect-to-login defect is fixed |
| Signed APK verification | Signature, certificate, package, version and static metadata verifier implemented; publisher opens a normal PR | PR #39; unsigned/debug/different-key replacements and non-increasing version codes are rejected |
| Menus | Recipe-library planner plus AI fallback; 100 library recipes; menus, substitutions, swaps and deterministic grocery maths implemented | Live health reports planner `auto`; final real-device flow still pending |
| Nutrition / household rules | Allergy exclusion, diet constraints, mixed-diet portions, children, pantry, pack rounding, perishability, budget checks and quality preferences implemented | Backend tests pass; representative pilot acceptance is still required; never advertise guaranteed allergen safety |
| Android experience | BG/EN onboarding, budget/household/store selection, menus, shopping, profile, offline shopping cache, pantry/barcode tools, timers and reminders implemented | Repository evidence; physical-device QA remains pending |
| Data ingestion | KZP/retailer feeds, store selection, fallback prices, data freshness and degraded-feed handling implemented | Live health reports all ten chains fresh; latest CBA TinyFish attempt failed, requiring fallback verification |
| Production database | Supabase is ACTIVE_HEALTHY; migrations exist; no public table without RLS | Read-only metadata checks; database advisor warnings require review, not blind permission changes |
| Data volume | 15,791 products; 3,880 mapped to ingredients; 191,123 price rows | Live aggregate query on 3 November; about 24.6% mapping coverage, not complete catalogue coverage |
| Billing code | Checkout, recurring plans, trial controls, portal, cancellation and 48-hour refund logic implemented; webhook function ACTIVE | No Stripe events or subscriptions recorded; no live end-to-end acceptance yet |
| Stripe connection | Stripe plugin is installed/enabled; owner reconnected the Peshets account in live mode | Connection verified. No product tagged `app=koshiyam` and no KoShiYam Supabase webhook are present in that account; charges/payout activation remains unverified |
| Admin and privacy controls | Verified admin backend, confirmed-email checks, user scoping, issue reporting, account deletion and consent controls implemented | PR #34/#36/#37 and tests; complete signed-device checks and live deletion verification still needed |

Current served APK is still legacy **1.3.9 / code 13**:

```text
APK SHA-256: f6ec0359a56802d9e09db8d72a763ba417e976480f67f0121ac9247b540177e0
Certificate SHA-256: a225c1c84a872886c0bff5a9d95343768651ffd330fa4b22e589841b88f45119
Introduction commit: 60b908ebd0f63db0882b87949886ddd00e974a6b
```

That binary has not been rebuilt from current main. Its JSON identifies the old introduction commit,
not a newly attested build. Current signed publisher stopped with `Missing KEYSTORE_BASE64` in job
[125636055203](https://github.com/beezelbutt94/App/actions/runs/41549991013/job/125636055203).
This proves the first missing prerequisite; it does not prove the other signing settings are configured.

## 2. P0 — release ownership, signing and distribution

- [ ] **R01 — Establish the exact release source.** Agent: select reviewed main SHA, freeze release scope,
  record matching API/web deployment SHAs. Acceptance: source, build, tests and APK all refer to the same
  code. Any code change after testing requires a rebuild and the affected tests, followed by full final checks.
- [ ] **R02 — Restore original signing identity.** Owner: securely configure `KOSHIYAM_KEYSTORE_BASE64`,
  `KOSHIYAM_KEYSTORE_PASSWORD`, `KOSHIYAM_KEY_ALIAS`, `KOSHIYAM_KEY_PASSWORD` in `android-release`.
  Acceptance: private key produces the pinned existing certificate; secure backup and recovery owner confirmed.
  Never send the keystore/passwords in chat or commit them. A newly generated unrelated key is not a fix.
  Owner requested recovery help; see [SIGNING_KEY_RECOVERY.md](SIGNING_KEY_RECOVERY.md) for findings and the
  original build-session link. **3 Nov: the original keystore was located and matches the pinned certificate;
  it was handed to the owner privately. Remaining: owner backup plus the four `android-release` secrets.**
- [ ] **R03 — Protect release credentials.** Owner: restrict `android-release` to main, require an accountable
  reviewer and configure the scoped `APK_PUBLISH_TOKEN`. Agent: verify resulting workflow behavior without
  printing secrets. Acceptance: unreviewed PR code cannot access signing credentials; failure preserves downloads.
- [ ] **R04 — Protect main.** Owner/repository administrator: require current CI including `release-quality`,
  `apk-download`, normal review and no direct release bypass. Current main is reported `protected: false`.
  Acceptance: an intentionally failing check prevents a normal merge. A CI failure alone cannot prevent an
  administrator from bypassing it when branch protections are absent.
- [ ] **R05 — Complete Android release checks.** Agent: release unit tests, Android release lint, minified/R8
  compilation and signed build. Acceptance: no suppressed blocking finding, valid package `bg.koshiyam.app`,
  supported SDKs, non-debuggable/non-test-only manifest, increasing versionCode and expected signing certificate.
  An internal unsigned compilation check is not a launch APK and must never be uploaded as one.
- [ ] **R06 — Keep one immutable signed candidate.** Agent/QA: download the signed APK proposed in its publication
  PR, compute hash, and test those exact bytes. Acceptance: QA report, acceptance JSON and published file hashes
  agree. Do not rebuild after QA and present different bytes as the tested artifact.
- [ ] **R07 — Complete the acceptance record.** QA/owner: fill all 13 gates in `release/acceptance.json` with real
  dated evidence and named testers; approve only after all pass. Agent: run `release-acceptance.py` against the
  exact APK and source CI. Acceptance: no pending, skipped, stale, wrong-source or wrong-hash gate can pass.
- [ ] **R08 — Complete the primary-domain cutover.** `koshiyam.app`, its `www` redirect,
  `admin.koshiyam.app` and `api.koshiyam.app` are connected to the existing Vercel projects with
  verified HTTPS responses. API/web environment settings were updated and reviewed main redeployed.
  The public APK download from the new apex passes byte/hash/MIME checks. This migration updates
  app defaults, branding and legal URLs in source; final source deployment remains pending. The owner confirmed the hosted Auth URL changes
  saved; redirect probes and full email acceptance are separate checks. Keep the old API alias for existing APKs. See
  [DOMAIN_MIGRATION.md](DOMAIN_MIGRATION.md) for exact provider settings and evidence.
- [ ] **R09 — Verify final delivery.** Agent: compare APK bytes on Vercel, admin and advertised public URLs,
  direct and version/hash query requests, browser download and revalidation. Acceptance: HTTP 200 without login,
  APK MIME, attachment disposition, exact byte count/hash and JSON provenance; no HTML disguised as `.apk`.
- [ ] **R10 — Reconcile version endpoint.** Agent: confirm `/api/version` latest version/code and download URL
  match the accepted artifact. Current endpoint still reports version 1.3.9/code 13. Do not raise the minimum
  supported version until the tested replacement is obtainable and the upgrade path passes.

## 3. P0 — identity, onboarding and real-device quality

- [ ] **A01 — Configure KoShiYam Google OAuth.** Owner/cloud administrator: use the KoShiYam Web client and an
  Android client for the actual package and signing SHA-1; enable Google in Supabase; add the proper callbacks.
  Current admin provider check returns `enabled:false`. Agent/QA: test Android and web with a non-admin account.
- [ ] **A02 — Production email sender.** Owner: configure authenticated SMTP and provider DNS records; confirm
  Supabase Site URL and Android/admin redirect allowlists. QA: external-address signup, confirmation, expired link,
  password reset and retry/rate-limit paths. Acceptance: a fresh external user can verify and sign in; no localhost,
  blank callback, confirmation bypass or repeated rate-limit loop.
- [ ] **A03 — Authentication lifecycle.** QA: correct/incorrect password, unconfirmed email, Google cancel/failure,
  token expiry/refresh, sign-out, reinstall and multi-session behavior. Acceptance: clear errors, no unauthorized
  screen or stale privileged session; no secrets/tokens in logs.
- [ ] **A04 — Administrator separation.** Agent/QA: normal user cannot call dashboard/admin actions; configured
  admin can load current metrics; unconfirmed/deleted/revoked users are denied. Acceptance: UI and direct API checks.
- [ ] **A05 — Onboarding and permissions.** QA: household sizes/ages, all supported diets, multiple allergies,
  disallowed ingredients, budget/date validation, GPS denied/approximate/off, city fallback, empty stores, BG/EN
  and process restart. Acceptance: preferences survive correctly and no invalid household reaches planning.
- [ ] **A06 — Physical-device matrix.** QA: fresh install and upgrade over the currently served APK on at least
  two physical Android devices; cover the minimum supported API 26 with a device/emulator and a current Android
  version. Exercise small screens, large text, keyboard, accessibility focus, permission denial, low connectivity
  and background/resume. Acceptance: recorded devices/OS, hashes, results and no unresolved critical crashes/ANRs.
- [ ] **A07 — Release diagnostics.** Agent/QA: prove crash consent defaults, redaction, actionable error reports,
  no accidental analytics collection and no secret-bearing debug behavior. Archive mapping files privately for
  the accepted build and verify a controlled non-production error is diagnosable.

## 4. P0 — planning, prices, safety and offline behavior

- [ ] **P01 — Run the signed-app journey.** QA: new user → verify → onboard → select stores → generate a full
  plan → inspect recipes → shopping → swap → persist/reopen. Acceptance: all screens work against the exact
  intended API/database; no debug-only assumptions or sample menus presented as real output.
- [ ] **P02 — Safety matrix.** Agent/QA: each declared allergen and combinations; vegan/vegetarian/high-protein/
  supported restrictions; mixed-diet households; child ages; pantry exclusions; swaps and recipe text. Acceptance:
  deterministic constraints hold, failures are safe, traces/label guidance is clear; qualified review of health
  claims where needed. Automated exclusions do not establish medical suitability or contamination safety.
- [ ] **P03 — Budget and grocery totals.** Agent/QA: impossible/tight/normal budgets, portions, sold-by-weight,
  whole packs, leftovers, pantry and loyalty prices; compare independent arithmetic to UI totals. Acceptance:
  no silent budget overrun, no double counting, clear estimates and missing-price explanations.
- [ ] **P04 — Store/data coverage for the pilot.** Agent/owner: choose supported pilot cities/stores and verify
  representative baskets, mapping and valid offers. Current mapping is 3,880/15,791 products. Acceptance:
  sufficient actual ingredients for chosen scenarios; unmapped products and baseline estimates are not falsely
  advertised as full current-price coverage. Do not require mapping unrelated products before a small pilot.
- [ ] **P05 — Resolve/degrade failed feeds correctly.** Agent: investigate CBA TinyFish failure and prove KZP/
  baseline fallback. Acceptance: each advertised chain is fresh or clearly labeled degraded; errors alert an
  owner. All-chain freshness being true does not establish every upstream source succeeded.
- [ ] **P06 — AI availability and cost.** Agent/owner: test direct provider and fallback behavior. Gateway currently
  reports `no_credit`; the recipe library is available. Acceptance: auto mode either delivers safe plans or gives
  an actionable failure; funded paths, quotas and spend caps are verified before promising AI-only features.
  No credits are purchased automatically.
- [ ] **P07 — Offline/household sync.** QA: tick shopping items offline, restart, regain connection, concurrent
  member updates and membership revocation. Acceptance: no lost/duplicated checks or cross-household data; swaps
  requiring internet fail clearly; cache ownership changes safely on sign-out.
- [ ] **P08 — Stability/performance.** Agent/QA: measure startup, menu generation, scrolling, network retries,
  repeated taps and interrupted requests on representative devices/concurrency. Record measured limits and
  agreed pass thresholds before the final run. Acceptance: no hangs, double actions, unbounded retries or
  server timeouts; acceptable user-visible latency under the intended pilot workload.

## 5. P0 — billing, consumer information and privacy

- [ ] **B01 — Confirm the Stripe account and live capability.** DONE: owner reconnected the already-installed
  Stripe plugin; Peshets account is accessible in live mode. Owner: verify activation, payout details and charges/payout capability.
  Test keys shared earlier are not live credentials. Rotate the exposed test secret in Stripe. Agent: inspect
  metadata only; never print/store secret values or switch modes silently.
- [ ] **B02 — Provision verified live configuration.** Owner/agent within approved scope: protected live/restricted
  server credential, correct EUR catalogue, live webhook endpoint/signing secret and portal. Current API has a
  protected `STRIPE_SECRET_KEY` variable, but presence does not prove mode, validity or account identity.
  Read-only inspection of the connected live account found no product tagged `app=koshiyam` and no webhook
  for `https://vrmcostsvticqtyqycky.supabase.co/functions/v1/stripe-webhook`. Existing unrelated integrations
  must be preserved. No
  browser-public secret variables; add a publishable key only if the actual frontend integration needs one.
- [ ] **B03 — Complete sandbox lifecycle tests.** Agent/QA: trial eligibility, first payment, renewal, decline,
  SCA/3DS, duplicate checkout, cancel during trial, cancel after payment, 48-hour refund boundary, after-window
  cancellation, portal plan change, webhook duplicates/retries/out-of-order delivery and invalid signatures.
  Acceptance: correct Stripe and Supabase state, no double charge/refund or entitlement drift.
  Follow-up source fix on `continue/worker-handoff-20261103`: unavailable or malformed trial-eligibility
  results now stop Checkout instead of silently removing the trial. Confirmed ineligibility still offers
  the paid plan. Regression tests use isolated service boundaries; live sandbox acceptance remains OPEN.
- [ ] **B04 — Review missing risk events.** Agent: source currently subscribes to subscription/invoice lifecycle
  events; assess refund/dispute/fraud-warning reconciliation and implement any needed handlers with tests before
  paid launch. Acceptance: real charge reversals and billing risks cannot leave incorrect Premium entitlement.
- [ ] **B05 — Approved live smoke test.** Owner/QA: after sandbox success, explicitly authorize one bounded live
  purchase/refund using an agreed account and amount, then inspect webhook/entitlement records. Acceptance:
  successful end-to-end evidence. Current database has zero Stripe events and no subscriptions; live payments
  have not been demonstrated. No customer charge is authorized merely by this checklist.
- [ ] **B06 — Legal and Checkout consistency.** Owner + qualified reviewer: fill company UIC/EIK, address,
  support/privacy contacts, launch date and applicable VAT details in both languages; finalize terms/privacy/
  refund/health disclosures and actual recurring prices/trial conditions. Templates still contain placeholders.
  Agent: audit links/labels. Follow-up source fix on `continue/worker-handoff-20261103` removes the
  terms-free retry and blocks the legacy `STRIPE_REQUIRE_TOS=0` setting before billing setup. Missing
  Stripe terms configuration returns a safe unavailable response. Acceptance: approved documents and
  required consent cannot silently disappear; company details, legal review and real Checkout QA remain OPEN.
- [ ] **B07 — Tax/invoicing decision.** Owner/accountant: determine applicable registrations, VAT treatment,
  invoice details and evidence retention. `automatic_tax` is currently false. Do not call tax collection ready,
  or enable it on assumption; Stripe Tax needs the appropriate active registrations and verified configuration.
- [ ] **B08 — Data deletion and consent.** QA: consent capture/withdrawal, account deletion, active subscription
  handling, repeated deletion, expired sessions and household data. Acceptance: no orphan access or recurring
  charge after the documented deletion path; retention and backups match the approved privacy notice.

## 6. P0/P1 — security and operations

- [ ] **S01 (P0) — Access-control review.** Agent/security reviewer: verify auth, ownership, household membership,
  admin APIs, RPC grants and the nine authenticated SECURITY DEFINER warnings. There are zero public tables
  without RLS. Seven server-only tables have RLS/no-policy informational notices. Review intended behavior;
  do not add broad policies or revoke required functions to silence the advisor.
- [ ] **S02 (P0) — Secret and dependency checks.** Agent: current audits, secret scanning, permissions, release
  logs, APK strings and CI credentials. Acceptance: no known unmitigated high/critical finding or leaked server
  secret; reviewed/pinned release actions. Maintain the existing certificate-pinning expiry/rotation plan.
- [ ] **S03 (P0) — Monitoring/support readiness.** Owner/agent: configured crash reporting, API error visibility,
  scraper alerts, billing webhook alerts, uptime checks and a real support mailbox with a named responder.
  Acceptance: controlled failure reaches the responder; no reliance on unconfigured optional SDKs.
- [ ] **S04 (P0) — Recovery rehearsal.** Owner/agent: confirm backup plan, isolated database restore and previous
  deploy/APK rollback or forward-fix procedure. Acceptance: documented recovery owner and successful isolated
  restore. Never rehearse destructive recovery on production or downgrade users to an incompatible APK.
- [ ] **S05 (P0) — Abuse/cost limits.** Agent/owner: generation/swap quotas, signup limits, admin exemption,
  request validation, external-API budgets and provider failure behavior. Acceptance: normal users cannot
  create unbounded paid work or access another household; admin-only exemptions remain bounded operationally.
- [ ] **S06 (P1, escalate if policy requires) — Password breach protection.** Owner: enable Supabase leaked
  password protection if supported by the chosen plan, or document a reviewed alternative. Advisor reports it
  disabled. No automatic paid-plan upgrade.
- [ ] **S07 (P1) — Production migration parity.** Agent: reconcile migration names/content between repo and
  production; historical version strings differ. Acceptance: clean-database CI and deployed schema semantics
  agree. Do not replay migrations blindly against existing production data.
  *Evidence, 12 December 2026 (not yet accepted):* schema semantics were compared read-only, object by object;
  four production-only migrations were recovered into the repository and a clean replay now matches production
  except for three recorded differences. The ledger's version strings still differ. See
  [release/SUPABASE_SCHEMA_PARITY_2026-12-12.md](release/SUPABASE_SCHEMA_PARITY_2026-12-12.md).

## 7. Full test run and immutable release acceptance

See [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md) for exact execution and the matrix. In order:

1. Freeze reviewed source; complete every core and release-quality CI job. No skipped required test.
2. Build/verify a signed release with the original key; keep the exact candidate bytes for all remaining QA.
3. Run the functional/device/security/billing/legal/delivery matrix against those bytes and intended services.
4. Close every critical/high defect; repeat affected tests, then the full final test run. Do not lower severity,
   disable checks, add lint suppressions, remove features or change acceptance thresholds merely to get a pass.
5. Fill/approve the acceptance record within 72 hours of the final release decision, with evidence links.
   The record identifies SHA-256, source commit, signing identity, version and source CI run.
6. Verify publication PR checks and branch protection, merge via the normal reviewed path, then verify all
   live URLs. A merge, domain change or credential change that invalidates evidence requires re-verification.
7. Owner records the final pilot release decision; only then invite the first testers. No broad announcement,
   advertising spend, live customer charge or Google Play publication is implied by checklist completion.

The machine checker binds the acceptance record to the actual changed public APK and its main CI run,
requires every named gate to pass, rejects stale or future-dated evidence, and rejects code changes after
the candidate source. It validates accountable evidence records; it does not itself perform physical-device,
legal or payment tests, and a human must review the linked evidence. The committed initial record is pending.

## 8. Pilot operation, then public launch

- [ ] **L01 (P0)** Owner: nominate a small invited cohort and supported cities/devices; prepare support and consent
  instructions. Proposed size is 5–10 testers; confirm the actual cohort before invitations. Do not message anyone
  automatically. QA: exercise a complete grocery/planning cycle with realistic households.
- [ ] **L02 (P0)** Owner/QA: approve start only after sections 2–7 pass. Record accepted APK hash, installation
  instructions, known non-blocking limits, issue route, incident owner and rollback trigger.
- [ ] **L03 (P1)** Agent/QA: monitor crashes/ANRs, auth success, generation failures, data freshness, shopping sync,
  billing state and support reports during the pilot. Define numeric expansion thresholds before evaluating the
  results. Any safety, money, access-control or data-loss defect pauses expansion immediately.
- [ ] **L04 (P1)** Owner: review pilot evidence and approve expansion separately. Recheck live billing, legal,
  domain, support capacity and release evidence before public download promotion.
- [ ] **L05 (P1)** Agent/owner: prepare release notes, accurate screenshots, onboarding help/FAQ, support contact,
  privacy/refund links and truthful data/AI limitations. Publish only after acceptance; no unsupported claims.

## 9. Later backlog — do not delay the verified APK pilot for these

- [ ] Google Play: choose the billing/distribution approach under the current Play policy; prepare Play signing,
  current account-specific testing requirements, listing, Data Safety and deletion URL, target audience and
  current SDK requirements. Verify actual Console requirements instead of copying the old "20 testers" note.
- [ ] Play Integrity and automated Play delivery, if needed for that distribution.
- [ ] Viral recipe feed/official video API integration; do not add scraping workarounds.
- [ ] Receipt scanning, spending insights, travel-cost store routing and referral incentives.
- [ ] Wider product normalization, extra city/store coverage, PostGIS or other scaling changes when measured
  load justifies them; keep source permission and data licensing requirements intact.
- [ ] Consent-based product analytics and server push notifications if the pilot shows a need; current local
  reminders and issue reporting remain the baseline.
- [ ] Growth content/SEO/social campaigns after public acceptance; no marketing spend has been approved.

## 10. Immediate work order and owner handoffs

**Agent work now:** maintain this checklist; add exact-APK acceptance checks and release lint/unit/minified
build CI; run them, fix evidenced defects, re-run required checks and keep the release decision on HOLD.
Continue source/configuration fixes on reviewed PRs without inventing credentials or completion evidence.

**Launch preparation verification:** initial PR #40 code commit `1ccfea71131e7dcd3f8d5a5bf113fc670617f8b5`
passed all eight automated jobs in [CI run 41552931757](https://github.com/beezelbutt94/App/actions/runs/41552931757),
including release unit tests, release lint and minified compilation. The six publication tests and eleven
acceptance tests also passed locally. The actual pending record was rejected as intended. No signed APK,
physical-device acceptance or live payment acceptance is implied by those results. Later documentation-only
updates preserve the tested application/workflow code; their own CI status must still be inspected before merge.

**Audit and remediation, 12 December 2026 (pull request #340, not merged when this was written):** a full audit
found 61 confirmed defects, and the reviews and checks after it 40 more; all are fixed except one left on
purpose. The findings, what was and was not verified, the deployment order and the owner steps are in
[LAUNCH_READINESS_2026-12-12.md](LAUNCH_READINESS_2026-12-12.md). That report ticks no item in this checklist
and the decision stays HOLD. It also records that the version endpoint reported `1.4.0+1067.7c54b4f`
(code 101067) on 12 December, so the "1.3.9 / code 13" lines in section 1 and item R10 are out of date.

**Recipe-only change, 23 December 2026 (same pull request #340, not merged when this was written):** on
15 December the owner asked for a site that makes menus and recipes only. Prices, the budget, shop choice,
brochures, loyalty cards, the savings calculator, "what I have at home" and the online product search are removed
from the website and the API, and price and brochure collection is switched off. Nothing is deleted from the
database, and the Android app is not changed yet. Items of this checklist that speak of prices, shops, brochures
or paid plans are left as they are for the owner to strike or keep; section 4 of the report lists what changed,
and its section 3.7 lists the owner's steps. That report ticks no item here and the decision stays HOLD.

**Owner prerequisites:** original signing keystore and safe credential configuration; Google OAuth + SMTP;
domain/DNS access; Stripe live activation/configuration (connection now verified); public company/contact data;
named device testers and release approver. Supply secrets directly in protected settings, not chat.

**Release acceptance is currently blocked.** No corporate/production-ready certification or final APK is being
claimed. Complete every applicable gate and retain the evidence before changing this decision.

## Primary references

- [Main CI evidence](https://github.com/beezelbutt94/App/actions/runs/41549991013)
- [Launch readiness report, 12 December 2026, revised 23 December](LAUNCH_READINESS_2026-12-12.md)
- [APK publisher setup](APK_PUBLICATION.md)
- [Stripe go-live checks](https://docs.stripe.com/get-started/checklist/go-live)
- [Stripe subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks)
- [Stripe recurring tax setup](https://docs.stripe.com/billing/taxes/collect-taxes)
- [Current Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)
- [Supabase SECURITY DEFINER review](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [Supabase password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

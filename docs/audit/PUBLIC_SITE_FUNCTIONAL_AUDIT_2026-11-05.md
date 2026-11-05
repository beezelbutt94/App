# KoShiYam public-site functional audit — 2026-11-05

## Scope and evidence
- Public BG landing, EN landing, login, pricing, FAQ, APK download and linked legal pages were explored as a first-time visitor by TinyFish: https://agent.tinyfish.ai/runs/33130207-0a3b-4ec6-a6cc-56ac9a52d094
- Public URL extraction rechecked `/app/login` and `/en/app/login` (English route returned 404 before this PR).
- Source reviewed: `web/components/UserLoginForm.tsx`, `web/components/SiteShell.tsx`, `web/lib/authFeedback.ts`, `web/app/(bg)/app/login/page.tsx`, login callback and web auth tests.
- Existing MiroMiro inspection of `koshiyam.app` confirmed forest-green brand tokens, so UI changes preserve the current design.
- **Evidence limitation:** TinyFish was not authenticated to the user's app. The runner captures can be viewed at the linked run; downloadable standalone PNG files were not supplied by the browser tool. QA Wolf workspace reports `credit-purchase-required`, so no QA Wolf visual run was performed. Static/source evidence is not a substitute for device testing.

## Prioritized findings

| Priority | Finding | Evidence | Action / acceptance |
| --- | --- | --- | --- |
| P0 | Email registration absent from published entry experience | Public TinyFish first-time visitor found sign-in only; main-branch `UserLoginForm` lacked sign-up, while an unmerged feature branch has it | This PR adds visible BG/EN registration and strong password guard. E2E still required after deploy. |
| P1 | English login URL unavailable | Public read of `/en/app/login` gave 404; English marketing nav routed to Bulgarian login | This PR adds localized route, error messages, language switch and route links; verify 200 and locale. |
| P0 (unverified) | Google OAuth may fail for real users | Button visible; no completed OAuth session tested | Test provider availability, redirect, callback and Supabase session on Android + web. Do not call fixed based on button. |
| P0 (unverified) | Excessive groceries / repetitive recipes | Previously reported 20kg carrots / 80kg potatoes / 100 eggs and repetitive meals, not reproduced during signed-out run | Generate 10 realistic week plans for different household sizes, diets and allergens; inspect totals and nutritional quality. |
| P0 (unverified) | Android APK may lag behind web/admin | Published APK labeled v1.3.9 test build; authenticated install/upgrade not tested | Verify signed APK hash, install upgrade, Google auth, founder RBAC, menus and offline sync. |
| P1 (unverified) | Responsive/a11y issues | Agent described mobile-friendly hints but no breakpoint screenshots, keyboard audit or screen-reader test | Capture 360/768/1440 screenshots; check focus, contrast, errors and long menus. |
| P1 (unverified) | Price data provenance and publication claims | Landing shows illustrative basket and price claims; cannot confirm data freshness from signed-out page | Test selected prices against source, date and chain; label estimates explicitly. |
| P1 (unverified) | Pricing and paid/free scope | Pricing section shows €8 weekly, €20 monthly, €200 yearly; payment not exercised | Verify Stripe test checkout and accurate saving comparisons, renewal/cancellation copy. |
| P2 | APK sideload trust and download metadata | Android download entry present, test version label | Provide version, signature/checksum and safe update instructions before stable release. |

## Implementation in this PR
- Account creation is shown prominently before login form and uses existing Supabase Auth, not a new account system.
- Existing Google callback remains `/app/auth/callback` and the same session/account is used.
- Password strength reuses `isStrongPassword` from the web password recovery policy.
- English `/en/app/login` is implemented with translated signup/reset/status/error text, and Bulgarian navigation is unchanged.
- No payment, production deploy, RLS, APK or server Auth configuration is modified.


## Additional live evidence and security review
- Olostep crawled **14 public pages** on 2026-11-05: BG/EN landing, login, unauthenticated app, all linked privacy/terms/refund/EULA/disclaimer pages.
- Landing source previously showed a negative amount under `Saved with offers` / `Спестено от промоции`, and stated selected-branch prices were exact. These are potentially misleading because the sample is illustrative and store prices can change. This PR shows positive illustrative savings, adds explicit non-live-price disclaimers and corrects the English login hero CTA.
- Supabase Security Advisor reported **1 warning for disabled leaked-password protection**, **9 warnings for authenticated-executable SECURITY DEFINER RPCs**, and **15 INFO notices for RLS enabled without a policy**. All nine inspected RPC definitions reference `auth.uid()`, so the warnings do **not** establish an authorization bypass. Audit function-specific checks with least-privilege test accounts before altering access.
- Supabase Performance Advisor reported **20 foreign keys without covering indexes**, **8 repeated permissive policy cases** and **10 unused-index notices**. Benchmark workload first; do not indiscriminately add or delete indexes.
- Security and performance follow-ups are recorded in Todoist. No production database policy, function or configuration changed during this audit.

## Release acceptance
1. `cd web && npm run typecheck && npm test && npm run build` passes for this PR.
2. Public `/app/login` and `/en/app/login` return 200; registration action is visible at 360px and desktop widths.
3. New email account can be created in authorized staging with confirmation; existing account can log in; reset flow works.
4. Google OAuth completes with a real test account; errors are localized and tokens are never displayed.
5. Other P0s in Todoist (menus/allergies/quantity, APK and admin permissions) remain release blockers until separately verified.

**Verdict:** INCOMPLETE EVIDENCE for whole-product production readiness. The public marketing site loads, but the authenticated product workflows and mobile install were not validated by this audit.


## Follow-up: real Android emulator and public website audit — 2026-11-05

Evidence: Limrun disposable Android emulator `android_euna_01m6nryhtaftesn2ekr29zxpv5` (720 × 1616), Chrome direct download `https://koshiyam.app/download/koshiyam.apk`. Current TinyFish run: https://agent.tinyfish.ai/runs/3972eb43-7b05-407b-9ea8-13be73012144. Screenshots were captured by the emulator tool in the ChatGPT audit session.

- **APK download PASS**: Android Chrome downloaded `koshiyam.apk` (8.03 MB), despite a static crawler's failure to fetch the URL. Do not propagate the crawler failure as a confirmed broken download.
- **Fresh install PASS**: Android system installer displayed app `КоШиЯм` and `App installed.`; app launched and rendered registration and login forms without an immediate visible crash. **Upgrade over previous release NOT TESTED**.
- **P0 Android released APK / source mismatch**: On the actually installed APK, neither registration nor login screen displayed a `Continue with Google` button, including after scrolling login. Meanwhile the current `android/app/src/main/java/bg/koshiyam/app/ui/screens/AuthScreen.kt` on main already contains an unconditional Google `OutlinedButton` with `R.string.continue_with_google`. This strongly suggests stale APK distribution, differing built source, or a release pipeline issue; it does **not** prove backend Google OAuth is configured. Block release until the current signed artifact is rebuilt, installed, and the OAuth flow is completed with a fresh account.
- **P1 Android Bulgarian-language entry**: The installed APK's first login and registration screens render English (tagline, consent, labels and actions). Current `res/values/strings.xml` also has English defaults. Verify BG locale on a Bulgarian-configured Android system and implement consistent localized Android resources/settings before Bulgarian-market release. Emulator device locale was not checked; do not assume the APK ignores a Bulgarian device setting.
- **P1 Consent UX**: The installed login view requests acceptance of Terms/Privacy/EULA even for existing-account email sign-in. Inspect whether this is necessary and whether it blocks authentication; retain explicit consent where required for sensitive data/marketing.
- **P1 New authenticated-browser test limitation**: The second TinyFish run unexpectedly accessed `/app` in an already-active session and observed menu cards and links. This demonstrates the app is renderable with a session but does **not** prove fresh Google sign-in, registration, account isolation or that anonymous users cannot access private data.
- **P1 Work-in-progress entry**: The signed-in dashboard reportedly labels its web editor as under development. Do not advertise unfinished editing as available.

Sitelemetry full public website assessment recorded blended **84/100**, 41 findings (1 high, 16 medium, 17 low, 7 informational), but it is a *static* assessment, not evidence that menus or safety pass. The high-severity static finding `/app <main> empty` requires review in a JS-capable client: TinyFish could render the signed-in dashboard, so it is not verified as a total app failure. Security review flagged permissive CSP `unsafe-inline` and wildcard CORS; verify route-specific exposure, server controls and rollout safety before changing headers. Missing canonical, sitemap, JSON-LD and some duplicated public titles are lower priority than user-critical fixes.

**Todoist**: 15 audit/regression tasks were successfully created under the existing `Work` project; a new project could not be created because the account reached its active-project limit. Tasks cover OAuth, menus, allergens, Android install/update, RBAC, sync, security, SSR, onboarding, consent, price provenance, SEO, mobile UX and Supabase advisors.

**Updated readiness verdict: FAIL for publishing a new top-tier Android release** while the distributed APK lacks visible Google sign-in and critical user/safety tests remain unverified. New web changes in this draft PR are still unmerged/unpublished. Fix pipeline, test artifact, then release conditionally under the risk-based safety policy; do not treat a code-level UI button as evidence that the public artifact contains it.

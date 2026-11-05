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

# KoShiYam public website functional audit — 2026-11-05

## Scope and evidence

- Public browser run: https://agent.tinyfish.ai/runs/33130207-0a3b-4ec6-a6cc-56ac9a52d094
- GitHub source: `web/components/UserLoginForm.tsx` on `feature/zero-waste-audit-20261105`.
- Method: anonymous, first-time visitor testing on BG/EN landing, login, pricing, APK links and legal pages. **Not authenticated**, not a real Android installation, not a verified E2E OAuth flow.
- Audit verdict: **INCOMPLETE EVIDENCE for full release**, because menu generation, allergen enforcement, groceries, data sync, founder RBAC and Android install/upgrade were not exercised.

## Evidence-based findings / actions

| ID | Severity | Finding and evidence | Required verification / remediation |
| --- | --- | --- | --- |
| AUTH-01 | P0 release gate | Google sign-in button was visible at `/app/login`; OAuth callback and actual login were **not tested**. Historical user-reported failures remain unresolved. | Complete web and Android OAuth test using authorized test account; verify session, callback, disabled-provider and failure states. |
| FOOD-01 | P0 release gate | Historical user-reported repeated low-quality menus and implausible purchase quantities (20 kg carrots, 80 kg potatoes, 100 eggs); **not reproduced in anonymous browser test**. | Run 10 realistic week-long household/diet/allergen profiles; inspect portions, unit conversions, price provenance, variety and basket math. |
| AUTH-02 | P1 | Browser report did not identify an email registration control. Current branch `UserLoginForm.tsx` **does contain** an accessible registration toggle with Supabase `signUp` call. This is a **possible deployed-version discrepancy**, not a confirmed missing-code defect. | Inspect DOM + screenshot on production at mobile/desktop widths; compare deployed SHA, check visibility/scroll, end-to-end signup and email confirmation. |
| ANDROID-01 | P1 | Landing page advertises APK 1.3.9 as a test build. Browser found download URL but did not install, inspect signature, or verify features. | Validate artifact SHA-256/version/signature, Google and founder-admin UI, upgrade, permission isolation and rollback before replacing public APK. |
| UX-01 | P1 | No full responsive, keyboard accessibility, focus/error-state or offline flow test was completed. | 375/768/1440 pixel authenticated and anonymous screenshots, a11y and keyboard paths, client console and request failures. |
| PRICING-01 | P2 | Public visitor saw weekly €8, monthly €20 and yearly €200. No contractual or checkout validation. | Confirm Stripe prices and language; use like-for-like annualized comparison (€8/week is ~€416/52 weeks, €20/month is €240/year, yearly €200). |
| COMMS-01 | P2 | Anonymous pages communicate Android-first flow, with web menu functionality not verified. | Verify actual web features, then correct marketing claims and onboarding flow based on deployed behavior. |

## Public routes observed

`/`, `/en`, `/app`, `/app/login`, `/en/app/login`, `/#how`, `/#pricing`, `/#faq`, `/#download`, `/terms`, `/privacy`, `/eula`, `/refund`, `/disclaimer` (with corresponding `/en` routes). The anonymous browser report observed no 404 on these.

## Tracking

Tasks were created in connected Todoist for AUTH-01, FOOD-01, AUTH-02, ANDROID-01, UX-01 and PRICING-01 on 2026-11-05. QA Wolf workspace reported a credit-purchase-required state; paid QA Wolf runner and its own screenshot attachments were **not run**. TinyFish captured a web automation run; screenshot assets were not exported as downloadable evidence here.

## Deployment rule

**Do not publish the web release or new APK solely on the anonymous navigation result.** Auth, food safety, verified grocery quantities, security, upgrade path and build/CI must be independently validated. Recheck production after merge instead of assuming branch code is already live.

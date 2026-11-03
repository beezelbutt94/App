# Worker handoff synchronization — 3 November 2026

Sources: [shared worker conversation](https://chatgpt.com/share/6ae970a2-d54c-83eb-aee4-6fa9969d9904),
GitHub main `dd4a2a104efada938bbef8bc9066a290f05ad574` and the live service checks below.
The public page reader returned only a shell; the conversation's publicly embedded message data
was recovered to read the final direction. No live agent-to-agent communication is claimed.

## Controlling scope

Continue the secure, executable end-to-end app flow against the progress record. The latest worker
identified signing/distribution, real authentication, durable price ingestion, billing and security
as the unfinished areas. Use `LAUNCH_CHECKLIST.md` and `RELEASE_ACCEPTANCE.md`, not old tracker counts,
for the release decision. Keep launch HOLD until the exact signed APK passes all required gates.
Preserve unrelated projects and credentials; this handoff does not require destructive cloud cleanup.

## Integrated work confirmed

- PR #34: verified signup, current administrator grants/bans and callback-cookie fixes — merged.
- PR #38: duplicate price-feed rows are written once; database regression coverage — merged.
- PR #39: signed APK/provenance checks, publication PR automation and admin-host downloads — merged.
- PR #40: complete APK acceptance gates, release-quality CI, launch checklist and signing-key
  recovery record — merged. These checks do not establish device or payment acceptance.

## Fresh read-only observations

- API health: HTTP 200; all ten chain freshness flags true; 100 library recipes; AI Gateway `no_credit`.
- Anonymous dashboard API: HTTP 401 with `unauthenticated`, confirming the newer API is deployed.
- Supabase aggregates: 15,791 products, 3,880 products mapped to ingredients, latest observed price
  `2026-11-02T22:30:51.637615Z`; both sold-by-weight columns exist; one admin grant.
- Stripe event and subscription tables remain empty. No live payment acceptance is inferred.
- Google capability check: HTTP 200, provider disabled. Advertised apex domain: HTTP 503.
- Original signing-key availability and acceptance of a replacement APK remain unverified/blocked
  as detailed in `SIGNING_KEY_RECOVERY.md`. No key was generated or substituted here.

## Continued launch-blocker fixes

Checkout previously caught a missing-terms configuration error and retried without the required
terms checkbox. It also accepted `STRIPE_REQUIRE_TOS=0`. Regression tests reproduced both paths
as successful Checkouts. They now return `503 billing_not_configured`; consent is always required
on every session created by this endpoint, and configuration 0 stops before billing setup.

A failed/null `trial_available` result was treated as false, creating an immediate paid session
when eligibility could not be established. Regression tests reproduced this. Both errors and
malformed/non-boolean results now return `503 billing_unavailable` before Stripe setup, customer
creation or session creation. A real boolean false still allows the paid plan, with required terms.

Immediate-start consent validation and existing per-request Stripe idempotency are preserved.
The integration has a stable Checkout label; retries do not generate different label parameters.
Existing cancellation/portal routes are unaffected by the legacy terms-setting guard.

No live Checkout, charge, refund, account setting, secret, migration or acceptance approval was
created by these tests. They exercise the HTTP handler with isolated provider/database boundaries.
Provider sandbox and signed-device acceptance remain separate required evidence.

## Remaining owner and release prerequisites

Recover the original signing key into protected settings; configure Google OAuth and production
email/redirects; repair the public domain; verify Stripe live capability and sandbox lifecycle;
complete company/legal/contact details and device QA. The existing release record stays `not_ready`.
VAT/tax treatment and registrations still need the owner/accountant's decision; `automatic_tax`
has not been enabled or presented as ready. Prefer a scoped restricted server key for billing.

Full source CI and a reviewed PR are required before these source fixes can be called deployed.
Local continuation checks pass: backend typecheck and 181 tests, zero npm audit vulnerabilities,
and all 17 publication/acceptance safety tests. The new Checkout tests reproduced the failures
before the fixes. The committed acceptance record remains pending; no signing/device/payment
gate was marked passed from these source checks.

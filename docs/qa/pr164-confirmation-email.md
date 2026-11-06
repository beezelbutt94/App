# PR #164: signup acknowledgement without email delivery

## Confirmed evidence (2026-11-06)
Read-only Supabase Auth logs show three /signup requests at 16:48:36, 16:48:38 and 16:48:46 UTC, all HTTP 200 with action user_repeated_signup. A bounded read-only auth.users query confirmed that the affected account was already email-confirmed and its original confirmation was requested on 2026-10-27. Personal identifiers are deliberately omitted.

The public form treated every sessionless, error-free signup response as a sent-confirmation state. Such a response is also returned for repeated signup of a confirmed account. No SMTP delivery failure was established for these attempts.

## Correction
- Treat the response as an acknowledgement, not evidence of sending or delivery.
- Use identical neutral copy for new/unconfirmed and duplicate accounts.
- Provide direct login and password-reset actions, preserving the email address.
- Clear the acknowledgement on another signup or email edit; clear password after acknowledgement.
- Preserve provider failures as failures and redirect only on a real session.
- Do not inspect identities or expose account existence to the public client.

Admin components, shared authFeedback, Supabase configuration, database records and deployment settings are unchanged. No merge or production publication is requested.

## Verification
8 local Node assertions passed for accepted, authenticated, duplicate, rate-limit and provider-failure responses. Added Vitest regression coverage, including BG/EN guidance. Full Web CI and preview verification must run on the new commit. Inbox delivery for a genuinely new user is still not established.

References:
- https://supabase.com/docs/reference/javascript/auth-signup

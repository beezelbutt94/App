# PR #164: hosted email redirect configuration drift

## Confirmed defect
On 2026-11-06, an unauthenticated diagnostic GET to hosted Auth /auth/v1/verify with a deliberately invalid token, type=signup and the PR preview emailRedirectTo returned HTTP 303 with Location http://localhost:3000#error=access_denied&error_code=otp_expired...

Additional diagnostics confirmed: omitting redirect_to falls back to localhost; the exact production /app/auth/callback is retained; the production callback with next=/app/password-reset falls back to localhost. Thus the bare production callback is already accepted, while the tested preview and recovery variants are not.

The invalid-token error is expected. The localhost destination is the defect: the requested public callback was not retained. This diagnostic does not prove email delivery, successful token verification or a completed session.

The public form already supplies window.location.origin + /app/auth/callback for signup and password recovery. The checked-in site_url is https://koshiyam.app, but hosted Auth falls back to localhost. Repository config does not automatically update hosted Auth. An email template hardcoding SiteURL should also be checked if new links still ignore an allowed redirect.

## Prepared repository correction
Add exact production and PR-preview callback entries, including password-recovery next query, to supabase/config.toml. Preserve every existing redirect entry and every Admin/Google setting.

## Required hosted correction (not applied)
Project: koshiyam, vrmcostsvticqtyqycky
Dashboard: https://supabase.com/dashboard/project/vrmcostsvticqtyqycky/auth/url-configuration

1. Set Site URL to https://koshiyam.app (replace localhost).
2. Preserve ALL current Redirect URLs. Add these exact public destinations:
- https://koshiyam.app/app/auth/callback
- https://koshiyam.app/app/auth/callback?next=/app/password-reset
- https://koshiyam-web-git-fix-web-auth-onboarding-b79f17-bigar1234-7811.vercel.app/app/auth/callback
- https://koshiyam-web-git-fix-web-auth-onboarding-b79f17-bigar1234-7811.vercel.app/app/auth/callback?next=/app/password-reset
3. Do not change Admin URLs, providers, email confirmations, SMTP, passwords or user roles.
4. Reissue the relevant confirmation or recovery email. An old email can retain an old redirect; do not reuse it.
5. Follow the fresh email in the browser that initiated the request (PKCE verifier cookie). Verify the address remains on the intended host and /app or /app/password-reset is reached after authentication.
6. Repeat the invalid-token diagnostic with redirects disabled: no Location may point to localhost. This is only a redirect check, not an auth acceptance test.

The current Supabase connector exposes no hosted Auth configuration setter. No hosted config was changed and no merge or production release was performed. The PR remains blocked on applying and verifying the hosted correction.

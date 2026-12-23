/**
 * Response headers of the email-link confirmation pages (app/(admin)/admin/auth/callback and app/(bg)/app/auth/callback).
 * The same values are configured for both paths in next.config.ts: the built-in server keeps the configured value,
 * Vercel keeps the route's own, so both layers must agree.
 *
 * The page is one form with inline styles: no scripts, no fetches, no framing. Its address holds the link's one-time
 * token, so the address is never sent on as a referrer. The policy is "strict-origin", not "no-referrer": a browser
 * posts a form from a no-referrer page with "Origin: null", and the callbacks refuse any Origin but this site's.
 */
export const CONFIRMATION_PAGE_HEADERS = {
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "referrer-policy": "strict-origin",
} as const;

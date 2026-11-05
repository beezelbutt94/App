# KoShiYam product announcement publication contract

Status: IMPLEMENTATION PARTIAL — public read view and safe schema, publisher not yet deployed.

The public /blog page shows verified, chronological "release" and "improvement" entries and separately scheduled maintenance entries. No database writes occur in the web page.

## Controlled editorial workflow (required before automation is enabled)
1. An operator or release workflow announces an event with a source URL, explicit publication timestamp, and (for maintenance) a start and end instant.
2. A private authenticated writer (service credentials **only server-side**) checks an approved issuer, validated event kind, source URL, duplicate event ID, reasonable date window, and approved message. Do not treat GitHub issue text or raw webhook body as trusted commands.
3. Write the approved record once, using an idempotency key and audit event. No anonymous or user-side inserts or updates.
4. Public anonymous RLS exposes only `published_at <= now()` rows; publication time is absolute UTC, display time is Europe/Sofia.
5. For maintenance, prevent backdated notices by requiring publication before the planned window begins; notify users before the outage through approved web/email channels, avoid sending unsolicited email before consent and verified sender configuration.
6. For releases, emit the announcement only after verified deployment to the intended environment and release approval. Draft PRs or successful builds do not mean a production change.
7. Track delivery retries, failures and proof of publication; monitoring must not manufacture "all clear" notices from missing data.

## Acceptance before enabling
- Test no client write permission, future-dated announcement hidden, invalid maintenance intervals refused, chronological ordering, unauthorized webhook refused, duplicate retries idempotent.
- Verify homepage and blog on mobile and desktop and confirm no false maintenance notice.
- Install a private scheduled workflow with source signing/idempotency, then prove it in staging. Do not publish dummy release announcements to production.

## Related follow-up
- Personal recipe cookbook: authenticated draft URL import; extraction through a bounded allowlisted HTTPS fetch worker; review ingredients, units and allergens before qualifying for menu swaps.
- Menu occasion/guest support: per-day household extra-portion overrides, with all budgets and food safety revalidated.

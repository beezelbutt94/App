# Family pack preview

This preview combines the verified interest form from PR #292 and the delegated operator workflow from PR #295. It has no checkout, mailing list export or automatic email. The user sees an on-screen receipt. The server fixes the campaign at `family_pack_varna_v1` and proposed price at €9.90. Repeated submissions preserve the original record, including a withdrawal. Renewed consent after withdrawal requires separate handling.

## Isolation

Both web and API require an isolated Vercel Preview. Verify the compiled and runtime web database, API and administrator API origins and the deployed backend's database and credential scope. Leave `FAMILY_PACK_PILOT` unset outside this preview. Only the exact value `enabled` permits new operator grants and exposes the web flows. Production remains disabled even with this value set.

The database has a separate `family_pack_pilot_state.accepting_interest` switch controlling inserts, including direct Data API requests. Disabling the web flag alone does not disable the direct database API. Close intake at the database and revoke all temporary grants to end a test. Existing grants can still be revoked in the isolated Preview when its web and API flags are off.

The operator QA database already has the three original revisions. Compare definitions and permissions there. Do not replay `supabase/optional/family_pack_preview.sql` on that database. The file is a reference for a fresh isolated schema. The rollback test `supabase/tests/family_pack_preview.sql` uses simulated session claims on disposable PostgreSQL only.

## Acceptance with synthetic accounts

- [ ] Confirm disabled routes, hidden operator link, and direct intake denial. Confirm production has no pilot flows.
- [ ] Enable only the QA flags and database switch in an approved test window. Submit at `/app/family-pack` with confirmed email and explicit consent. Repeat the submission. Verify exactly one row and no email or payment.
- [ ] As the verified founder, grant `family_pack` for one day at `/admin/people`. QA grants expire within seven days. Confirm the audit record and reload the operator's PWA. Only the delegated workspace should appear.
- [ ] The operator must be denied access to finance, role changes and the founder dashboard. Verify the workspace returns at most 100 request IDs and timestamps. Verify one authorized withdrawal and one audit entry despite retries.
- [ ] Keep the operator tab open. Revoke the role without signing out. Use the same token to read and submit a stale withdrawal. Both operations must fail before returning rows or changing state. Refresh to confirm the link disappears.
- [ ] Repeat with expired grants, blocked users, and revoked or expired sessions. Check browser history and offline caches after logout. Revoke all test grants and close intake.

Grant and revocation use the existing founder API and its separate audit insert. Check both records after a backend error. The withdrawal and its audit insert are atomic. Any production proposal needs a separate reviewed forward migration, recovery evidence, privacy review, owner approval and a decision on renewed consent.

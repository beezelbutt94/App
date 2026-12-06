# QA browser linking

This optional trial records which two signed-in sessions the user confirmed together. The user signs in independently on both devices. It does not create sessions, grant access, transfer local files, bypass MFA or authenticate hardware. Do not use the marker for authorization, including admin actions. Native pairing is unchanged.

## Verify and enable

1. Run `supabase/tests/browser_link_qa.sql` on a disposable PostgreSQL 17 clone with the CI auth stub. It installs twice inside a transaction and rolls back. Never run this fixture on a hosted project.
2. Only after review, install `supabase/optional/browser_link_qa.sql` in one transaction on the isolated QA database. Check that its schema is not in the list of exposed API schemas. Grant no direct table access. PostgREST must validate signatures and expiry. The function checks the QA issuer, confirmed account and live sessions. See [Supabase session identifiers](https://supabase.com/docs/guides/auth/sessions).
3. Opt in with `KOSHIYAM_BROWSER_LINK=1` only on the matching web Preview and redeploy. The flag controls the web entry points. The underlying RPC becomes available to authenticated QA users when the SQL is installed.
4. On two devices signed in with the same verified QA account, open Preferences. Check the status and request a QR on the first device. Check the status on the second device and enter the text scanned from the QR or type the code printed below it. Refresh the first device’s status and enter the six digits displayed only once on the second device.
5. Check the status on both devices and a third session. Verify the five-minute challenge, revocation, simultaneous claims, another account, wrong PIN, lost response, expiry and sign-out. A second tab sharing the same login cannot serve as the receiver. Never include codes, tokens or request bodies in telemetry or screenshots.

## Limits and rollback

One pair per account lasts at most 24 hours. Fresh status checks revalidate the participating sessions. Linked status is a snapshot. Every active session for that account can revoke the pair. An invalid confirmation or five failed scans invalidate the request. There is a 30-second creation cooldown. A lost code requires cancellation and a new request.

The database retains at most one row per account. Expiry blocks use but is not physical deletion. During the QA trial, have the database owner remove expired rows after their cooldown. Deleting the account also removes its row. Do not enable this trial for real customer data.

To disable without deleting data, unset the Preview flag, redeploy, and in the QA database revoke both entry points in one transaction.

```sql
begin;
revoke execute on function public.qa_browser_link(text,uuid,text) from authenticated;
revoke execute on function browser_link_qa.command(text,uuid,text) from authenticated;
commit;
```

Verify the route returns 404 and authenticated RPC calls are denied. Obtain approval for cleanup of any remaining trial records. Existing logins are unaffected.

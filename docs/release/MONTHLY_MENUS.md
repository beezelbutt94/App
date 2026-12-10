# Monthly menus for the KoShiYam web PWA

The backend flag `KOSHIYAM_MONTHLY_GENERATIONS` must equal `1` to use the new policy. Unset it to keep the existing lifetime first menu. With the flag enabled, missing or incompatible reservation SQL blocks generation. This change does not configure users, deploy SQL or change production settings.

| Account | Free allowance each Europe/Sofia calendar month | Days per menu |
| --- | --- | --- |
| Ordinary | One menu, then one after sharing | Up to 3 |
| Designated free test account | Four menus total, including any previous free slots that month | Up to 7 |
| Accounts already entitled by has_active_subscription | Existing entitlement and daily safeguards | Existing limits |

Set `KOSHIYAM_TESTER_USER_ID` only on the backend to the privately verified Supabase UUID. Keep the value out of source, logs and public environment variables. Do not grant the database tester role for this arrangement. That role can grant premium access through `has_active_subscription`. Existing premium entitlements take precedence.

## Limits

- Sharing is self-attested. Users complete Web Share or explicitly confirm that they shared the link. Delivery cannot be proven. Cancellation or viewing the link does not claim a slot. The API accepts an authenticated assertion and enforces the monthly cap regardless of repeated assertions.
- A reservation counts against the month when it starts. The database serializes requests per user, checks the rolling daily cap and returns the original menu for the same request ID. Clients without a request ID get a fresh ID. The PWA preserves it during a transport retry in the same mounted component. After a reload, check history before starting another generation.
- A failed menu releases its slot. A retry with a new request ID can also release work abandoned for over ten minutes. Late completion cannot overwrite a failure. Archiving or deleting a completed menu retains the spent slot. The reservation history is removed on account deletion.
- The new ledger starts empty. Legacy free and share use is not imported. To avoid granting an additional benefit during transition, switch at a Sofia month boundary with old workers drained, or separately reconcile legacy usage under an approved migration. Do not run the earlier and new share policies concurrently.

## Release checks

- [ ] Run `supabase/tests/monthly_menu_reservation.sql` against disposable PostgreSQL 17 CI on fresh and restored schemas. It includes the proposed SQL in a transaction and rolls it back.
- [ ] Map the live migration ledger. Verify private backup and restore. Use `supabase migration new monthly_menu_reservation` to assign an approved forward version to `supabase/optional/monthly_menu_reservation.sql`. Install it once, atomically. Check object signatures and grants first. Do not replay the whole migration directory.
- [ ] In an isolated preview point web auth, API, admin API and backend credentials at the same QA environment. Verify the API identity and enable only that backend's flag. Use a QA-only test UUID.
- [ ] Test two users, household members, subscription changes, a month boundary, duplicate and concurrent requests, failed/time-out recovery, native share cancellation, manual confirmation and all tester limits. Verify direct anonymous and signed-in table access and RPC calls are denied.
- [ ] Obtain owner approval for the production window, new SQL, private account setting and flag. Check storage headroom and restore evidence first. Verify actual users see the intended allowance before updating public claims.
- [ ] To roll back, drain workers, disable the flag and redeploy the backend. Keep the ledger. Successful free reservations maintain the legacy first-free counter. Review any intervening legacy usage before re-enabling.

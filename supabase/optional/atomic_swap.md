# Optional transactional meal swaps

This proposal is outside automatic migrations. When ATOMIC_SWAP_ENABLED is missing or 0, POST uses the legacy writer. It remains vulnerable to partial changes and quota races. PUT is refused. A value of 1 requires the v1 and v2 service-only functions, a receipt table and an updated client. Invalid flags and missing functions fail closed.

## Before enabling

1. In an isolated PostgreSQL database with current migrations and synthetic accounts, run `psql -v ON_ERROR_STOP=1 -f supabase/tests/atomic_swap.sql`. The test installs the proposal twice, checks grants, rollback, duplicate requests and ownership, then rolls back.
2. Check actual privileges for service_role, including read and lock privileges on menus, groceries and preferences. Test `select has_function_privilege('service_role', 'public.has_active_subscription(uuid)', 'execute')`. If false, leave the feature off. Review any ACL change separately. The proposal grants no rights to this dependency. Check PostgREST RPC responses and verify anon and authenticated clients cannot call any of the four functions or access receipts directly.
3. Test with the updated UI and API in QA. Include a dropped response after commit, simultaneous identical requests, altered commands, the last available swap, stale tabs, and competing requests for different menus. Each successful swap must change the cart, totals, usage and receipt in one transaction.
4. Restore-test a private backup and obtain deployment approval before applying the optional SQL to production in a single transaction. Drain older handlers before enabling the flag on all API instances. Older clients lacking a request UUID and the displayed recipe ID must upgrade. Legacy handlers do not use receipts.

## Lost responses

The PWA keeps the original request in memory after a timeout. The user can manually send the exact request again with PUT. A matching committed request returns only an acknowledgement. The UI refreshes the menu from the server. If there is no receipt, the updated API runs the same validation and transaction as POST. The server checks the dish ID and serializes commits across the owner's menus. Duplicate outcomes cannot consume another swap. Quotas are unchanged.

Each successful transaction inserts a receipt with owner, menu, request UUID and a digest of the day, slot, original recipe ID, reason, source and optional book ID. No copy of the recipe or health settings is stored. Receipts cascade on deletion of the menu or profile. Reusing the key for a different command fails.

## Limits and recovery

After leaving the screen, the UI no longer has the request UUID. Inspect the saved menu before starting another swap. When the legacy writer is active, refresh the saved menu manually. The transaction cannot roll back an earlier legacy write. If two requests overlap, both may plan before one commits. External provider calls are outside the transaction.

The optimistic token checks the stored menu, owner's preferences, existing grocery rows and latest swap ID. The service still verifies identity, allergens, diet and quality. The transaction does not lock the retailer feed. Keep all functions and receipts during rollback. Never fall back automatically to the legacy writer. Review compatibility with any older application before restoring it.

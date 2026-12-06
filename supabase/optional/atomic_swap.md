# Optional transactional meal swaps

The proposal is outside automatic migrations. The API keeps its existing multi-write path when ATOMIC_SWAP_ENABLED is absent or 0. That path remains vulnerable to partial updates and quota races. Setting it to 1 requires both service-only functions. An absent function, ambiguous response or invalid flag blocks the operation.

## Before enabling

1. Use an isolated database with current migrations and synthetic users. Run the rollback test with `psql -v ON_ERROR_STOP=1 -f supabase/tests/atomic_swap.sql`. It installs the proposal twice in one transaction, verifies grants and failures, then rolls back.
2. Review RLS and actual table grants for service_role, including lock privileges on menus, groceries and preferences. Both functions use invoker rights. In the hosted project, check `select has_function_privilege('service_role', 'public.has_active_subscription(uuid)', 'execute')`. If false, leave the feature off. Review any required ACL change separately. The proposal grants no rights to this dependency. Only the rollback fixture sets up this privilege and first simulates its absence. Check the actual PostgREST RPC responses and verify anon and authenticated clients are denied.
3. Apply the optional SQL in one transaction only after the owner's separate database approval, a tested backup and an approved window. Test in QA with ATOMIC_SWAP_ENABLED=1. Repeat concurrent swaps on one menu and against the rolling quota on separate menus. Confirm the cart, totals and audit change together.
4. Drain old swap requests and retire older handlers with access to this database before enabling all active API instances. A legacy writer does not share the transaction or the quota lock.

## Limits and recovery

The snapshot covers one stored menu, the owner's preferences, existing grocery rows and latest swap ID. The service remains responsible for identity, allergen, diet and quality checks. The transaction does not lock the retailer feed or implement idempotency for repeated HTTP requests with newly loaded inputs. A lost response requires reloading the menu before retrying. No automatic fallback is allowed after a failed RPC.

If verification fails, pause swaps and investigate while keeping the functions installed. Do not return to the legacy writer or remove functions while requests are active. Any downgrade requires a separate owner decision.

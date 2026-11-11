# KoShiYam acceptance test matrix (working plan)

Status: **NOT ACCEPTED**. This is a test specification, not evidence of a passed test.
Source baseline: `611454724a403835917bc485ce3bde9898033e9b` (2026-11-05). Re-check main, API/web deployment SHAs and signed APK hash before execution. Keep `docs/LAUNCH_CHECKLIST.md` and `docs/release/acceptance.json` as controlling release gates. Do not mark a gate passed from this document alone.

## Evidence rules

For every case capture: test ID, source commit, platform/build or APK SHA-256, environment, date (UTC), anonymized test account, input parameters, expected and actual result, pass/fail/block, issue/CI link, reviewer. Redact emails, tokens, addresses, payment details, raw support records and private health data. Use synthetic accounts and test-mode billing. Do not run paid scraping or live charges. Never modify the approval status automatically.

## Authentication and authorization (P0)

| ID | Test | Pass condition |
|---|---|---|
| AUTH-01 | Web Google OAuth login, fresh session, return callback, logout and relogin | Correct redirect allowlist, PKCE cookie/session established, no open redirect, logout invalidates backend session |
| AUTH-02 | Signed Android Google login on physical device, existing app upgraded in place | Account chooser opens, valid session established, correct Google OAuth client and registered signing certificate; record exact APK hash |
| AUTH-03 | Email sign-up, confirmation, sign-in, reset and expired reset link on web/Android | Successful legitimate flows; invalid or expired tokens rejected; no account enumeration |
| AUTH-04 | User A requests user B's menu and grocery list via direct API and Supabase RLS | 403/404 or empty response without other user's data; test revoked session too |
| AUTH-05 | Anonymous, user, support, admin, founder role matrix for UI and API | Least privilege, no client-controlled role escalation, protected admin actions audited |

## Menus and shopping (P0)

| ID | Test | Pass condition |
|---|---|---|
| MENU-01 | Generate 10 independent 3-day and 10 independent 7-day menus using fixed seeds and a documented preference matrix | Every request completes or returns a meaningful constraint error; assess recipe diversity and repetition without claiming unique recipes are guaranteed |
| MENU-02 | Household size 1, 2, 3, 4, 5 with adults/children represented | Portions and grocery quantities scale consistently; no negative/NaN/implausible bulk quantities |
| MENU-03 | Omnivore, vegetarian, vegan, low-carb; single and combined allergies | No excluded ingredient in recipes, add-ons or swaps; ambiguous allergen metadata fails closed |
| MENU-04 | Check eggs, carrots, potatoes, meat, weighted produce, oil, packs and leftovers | Quantities use coherent units and realistic shopping packs; no 100 eggs or 80 kg potatoes for ordinary short household plans |
| MENU-05 | Low/medium/adequate budget, all price sources and checkout pack rounding | Deterministic checkout sum equals grocery list, respects budget or returns explicit infeasible result; estimated prices visibly identified |
| MENU-06 | Replace a recipe after saving and offline sync | Cart is recalculated exactly once; no orphan items, duplicate purchases or stale totals |

Suggested deterministic menu fixture combinations: 1-person omnivore/3d; 2-person vegetarian/7d; 3-person vegan/3d; 4-person omnivore/7d; 5-person mixed adults-children/7d; 2-person low-carb/3d; 3-person dairy allergy/7d; 4-person egg allergy/3d; 1-person gluten allergy/7d; 5-person combined restrictions/3d. Execute each on both 3 and 7 days where feasible; label infeasible constraints explicitly rather than relaxing allergies.

## Production and delivery (P0 unless noted)

| ID | Test | Pass condition |
|---|---|---|
| PROD-01 | Save menu on web, open on Android; edit shopping state on Android, refresh web | Correct ownership, consistent revision, no silent overwrite or duplicate cart |
| PROD-02 | Airplane mode: reopen saved menu/list, make edits, restore connection | Saved data available offline, queued edits reconcile without data loss, conflict behavior explicit |
| PROD-03 | Inspect 10 chain feeds, dated offers, baseline ages, selected stores and estimated-price labels | Current prices distinguish real offers from estimates; stale data is not represented as current; verify coverage not only scraper job success |
| PROD-04 | Stripe test-mode checkout, webhook replay/order, cancellation, entitlement and refund logic | Signature validated, idempotent state transitions, no entitlement without valid event; no real charges |
| PROD-05 | Install old website APK then upgrade with exact signed candidate | Same package/signature, strictly increasing versionCode, preserved local data, login and basic flow work |
| PROD-06 | Web/API production revision, health, public download hash and rollback rehearsal | Matching source/deployment SHAs, rollback procedure tested in staging, production release requires approval |

## Current blockers and implementation links (not accepted)

- Android Google error is reproducible per user report before account chooser; PR #100 improves diagnosis, but OAuth root cause is not verified.
- Web login PR #91 is pending; requires Supabase redirect allowlist and end-to-end OAuth test.
- Revoked session/API authorization PR #96 is pending.
- Unrealistic egg cart PR #97 is pending; run MENU-01 through MENU-06 after integration.
- Signed candidate PR #99 is draft and cannot replace the public APK without exact 13-gate acceptance and owner approval.
- Missing physical-device, offline, billing and public-deployment evidence means launch remains HOLD.

## Execution order

1. AUTH-01 through AUTH-05; block any release on authorization failure.
2. MENU-01 through MENU-06, recording reproducible inputs and numerical outputs.
3. PROD-01 through PROD-06, including device, test-mode billing and real signed APK upgrade.
4. Populate `docs/release/acceptance.json` only from actual timestamped, reviewable evidence for the exact binary; release owner approves last. Never bypass the fail-closed CI gate.

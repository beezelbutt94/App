# Personal recipe book — phased safety contract

Phase 1 in this PR: private draft storage and manual entry or URL recording. **No remote URL is fetched by the web action**; no recipe is treated as verified or automatically swapped into a menu.

## Phase 2: protected recipe extraction worker
1. User submits a source link. Validate HTTPS and reject user credentials, custom ports, localhost, IP literals and known local hostnames in the web form. This is ONLY an initial input filter, never a sufficient network security boundary.
2. Job is queued with user ownership, input deduplication, rate limits and per-tenant quotas; no Vercel request waits for an LLM or crawler.
3. Fetch through a dedicated hardened provider/client with redirect and DNS rebinding protection, blocking internal addresses at every hop (IPv4/IPv6, private networks and cloud metadata). Reject unsupported MIME and responses over configured size. Never fetch arbitrary pages directly from an unrestricted serverless worker.
4. Prefer JSON-LD Schema.org Recipe fields. Extract title, original author/source, yield, ingredients (amount/unit), steps and declared allergens. AI may propose mapping but may never declare allergen evidence verified.
5. Store parse result as a **private needs_review draft**; require user confirmation and deterministic units/ingredient matching, verified nutrition and checked allergen assertions before import into validated recipe snapshots.
6. When the user requests a meal swap, allow selection only from a reviewed+validated recipe snapshot, enforce household dietary/child safety, day/meal slot, inventory, entire basket cost, grocery quantities and optimistic concurrency; abort without writing partial shopping changes if any validation fails.
7. Never publish private recipe content globally or scrape a copyrighted source for republication without right to do so. Preserve source link and attribution.

## Explicit acceptance
- Test owner and non-owner RLS; no anon writes or reads. Confirm migration is staged and current Android client remains compatible.
- Test harmful URLs including redirect, DNS rebinding, embedded credentials, IP literals, localhost, multi-encoding, large/unsupported responses.
- Verify missing nutrition, unverified allergens and unit ambiguity fail closed. Test 10 households including children and mixed diets.
- Live recipe extraction, automated approval, meal swap and Android syncing are NOT part of Phase 1 and must not be advertised as complete.

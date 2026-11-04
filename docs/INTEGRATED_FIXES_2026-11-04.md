# Integrated security and menu fixes — 4 November 2026

This integration combines the refreshed heads of three reviewed work branches:

| PR | Included head | Change |
| --- | --- | --- |
| #92 | 06c5ad95681f641bfa82ba59b7c2f51d43cc9e94 | Remove scraper provider-secret access/fallback, verify restricted Actions identity, deny failed robots permission checks |
| #93 | b7e97211cd209ed3b50432b9e75c3b61c66426aa | Persist explicit weight booleans so mixed packed/weighed grocery lists can be saved |
| #96 | ed88de997fa906e4085bc2677fb3dc03b037f276 | Check live sessions before authenticated app operations; use the actual selected-store preferences column in online search |

The only integration conflicts were additions to PROGRESS.md. Every added section was preserved.
The combined source passed all **302 backend tests**, TypeScript checking and a **380-file secret scan**.
The later main merge changes only the database CI shell pipeline; Git tree hashes confirm the application,
database and scraper source is identical to the tested snapshot. Final CI on the integration PR is required.

The scraper capability-revocation migration is already applied and verified on the hosted database.
The new backend session check uses an existing service-only RPC and requires no new hosted permissions.
Invalid JWTs do not invoke it; revoked sessions are denied; lookup outages fail closed with generic 503.
Direct Data API access retains existing RLS and JWT-expiry behavior after session revocation.

## Production evidence and remaining acceptance

Production web/API source is independently verified at main e217928, READY, following PR #89's CI-only
change. It does not contain these unmerged application fixes. Fresh public landing, API health/version
and APK metadata requests return 200. The public APK remains 1.3.9/code 13.

Current Vercel environment metadata shows the database/provider credentials and admin bridge marked
sensitive and production-only. The web project has no database, payment or provider keys. No decrypted
values were requested. This does not establish that historical credentials were never exposed.

A fresh controlled account completed registration, mailbox confirmation and login. Private-profile,
admin-claim and client quota checks passed; the EUR 1 budget was rejected. The EUR 300 generation then
failed on the weight-column persistence constraint fixed here. Its sessions were revoked, the test account
was erased through the app, and its private credentials were removed. Production generation must be
retried after deployment. The hosted confirmation redirect still points to localhost and requires repair.

A frozen public METRO snapshot gives the reported household seven days, 21 meals, 15 dishes and an
estimated EUR 105.09 basket. It buys 30 eggs for 28.5 needed. The only sugar quote buys 10 kg for 75 g of
planned use. Across 19 scenarios, 16 library plans generate, but low-carb uses 38.5 eggs per adult/week;
vegan, keto and milk-allergy cases need an AI fallback not verified by that offline assessment. These are
open quality findings, not a claim of clinical adequacy or current retailer availability. A separate worker's
egg-limit changes have not been included without integration review.

Hosted logs contain 15 Auth audit events in the reviewed 24-hour window. Only aggregate actions and
statuses were read. They cannot establish that all access was authorized or that no breach occurred.
Credential rotation, hosted Auth configuration, physical-device acceptance, signed APK publication and
the live billing lifecycle remain open. No real payment or refund was initiated.

# Live menu persistence regression — 4 November 2026

Source baseline: main `328da40b7c5e3fbb1441d95630b4a0218c04e667`.

A fresh controlled account completed production registration, mailbox confirmation and password login.
Login before confirmation was rejected. The email was delivered and verification succeeded, but its
redirect still pointed to localhost. Hosted Auth configuration remains a separate pending repair.

The authenticated account could see its own profile, could not see other profiles, could not change its
free-plan quota, and could not open either admin endpoint after setting editable `is_admin` metadata.
A EUR 1 budget was rejected with HTTP 422. The user's EUR 300 household profile (two adults, children
aged five and one, no allergies) was accepted for generation. The free tier correctly limited this
new account to three days; no paid entitlement was fabricated for the test.

Generation returned HTTP 202, then failed while saving the grocery list. A narrowly scoped query of
this controlled account's error log identified:

```
save grocery items: null value in column "sold_by_weight" of relation "grocery_items" violates not-null constraint
```

`weighedColumns` supplied `sold_by_weight: true` for loose goods but omitted the field for packed goods.
In a mixed PostgREST bulk insert, the columns come from the union of row keys, so omitted weight flags
become SQL NULL rather than using the column default. A read-only hosted `jsonb_to_recordset` query
independently confirmed the omitted/null and explicit-false behavior.

The serializer now returns an explicit boolean for every grocery line. Both generation and swap
already use this shared serializer. Price arithmetic, quantities, safety checks, quotas and database
constraints are preserved. No hosted schema change is required.

Two save-path regressions cover packed offers with explicit false and with an absent upstream flag,
each combined with a weighed offer. Both reproduced the production constraint failure before the fix.
The prior packed-display assertion now includes the required false flag. After the fix, the complete
backend suite passes all 294 tests and TypeScript checking passes.

Production generation must be retried after this fix is reviewed and deployed. Green local or preview
checks do not establish production success. The signed Android candidate and physical-device gates
remain separate requirements.

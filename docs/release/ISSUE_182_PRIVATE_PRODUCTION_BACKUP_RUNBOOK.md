# KoShiYam — private production backup and restore runbook (Issue #182)

**Status:** READY FOR OWNER-OPERATED EXECUTION; **NOT EXECUTED**. No backup file has been created or verified.  
**Production project:** `vrmcostsvticqtyqycky`, PostgreSQL 17.11, Free plan.  
**Limit:** No production writes, no migration, no PITR restore, no paid service, no APK publication.  
**Owner decision:** Production schema change remains **NO-GO** until a verified full backup and isolated restore.

## Why this step cannot be executed through the connected assistant

The Supabase connector can read migrations, configuration and metadata but exposes **no project backup export/download action** and does not provide an approved database-password handoff to an isolated operator host. Reading schema through SQL is **not equivalent to an export**. Browser tab access also requires a separately connected browser extension. Never supply raw database passwords, `service_role` keys, connection strings, SQL data dumps or customer data through chat, GitHub comments, Actions logs or public artifacts.

Supabase official guidance for Free projects: export regularly using `supabase db dump`, which applies Supabase-specific filtering. See:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/self-hosting/restore-from-platform
- https://supabase.com/docs/reference/cli/supabase-db-dump

## Safe owner/operator prerequisites

1. Use **trusted owner-controlled machine/VM**, ideally separate from the public website and development CI. Use full-disk encryption, private storage, a healthy machine, adequate free disk, no screen sharing, and a strict firewall. For an 8 GB RAM Windows laptop, allow sufficient space and use an already-approved local Docker installation; do not assume the process is lightweight.
2. Verify **Supabase CLI and Docker** and read exact current options: `supabase --version`, `supabase db dump --help`. PostgreSQL `psql --version` should support Postgres 17 for restore. Do not guess flags. The CLI may require Docker.
3. In Supabase dashboard choose **Connect** for project `vrmcostsvticqtyqycky`. Acquire a privileged, read-only-for-export compatible database connection and credentials **locally**, never in a ticket, PR, chat or terminal transcript. If in doubt about privileges, stop and review. Supabase recommends direct or session-pooler connection for backups.
4. Confirm that the destination is a **private encrypted volume**, and that the machine has permission to store protected personal data. Make sure the recovery destination is separate from production. Block public cloud sync, shared folders, GitHub repositories and CI artifact upload.
5. Pause if you cannot prove that your export captures all required data. The Supabase managed platform includes Storage objects, Auth configuration, secrets, external integrations and extensions that need **separate** consideration and are not all captured by a database dump.

## Export: owner-controlled shell only (illustrative)

Use the platform-recommended three-part export, **after reviewing current CLI flags and executing only on the trusted backup host**:

```sh
# Do NOT paste a real connection string into chat or a repo.
# The placeholder must be supplied locally by the authorized operator.
# Avoid shell history/process-list exposure and run with private OS permissions.
supabase db dump --db-url "<PRIVATE_DB_CONNECTION_STRING>" -f roles.sql --role-only
supabase db dump --db-url "<PRIVATE_DB_CONNECTION_STRING>" -f schema.sql
supabase db dump --db-url "<PRIVATE_DB_CONNECTION_STRING>" -f data.sql --use-copy --data-only
```

**Security gate:** the connection-string-on-CLI approach can expose credentials to shell history or local process-list observers. An operator must first choose an approved secret-management and local process isolation method. **Do not run the sample as-is on an untrusted or multiuser host.** Do not check in `roles.sql`, `schema.sql` or `data.sql`; treat all as sensitive, including role names and metadata. Supabase dump filtering may skip platform-managed objects; inspect the scope and limitations before treating it as complete.

Immediately encrypt the three exported files as one private, authenticated encrypted archive using approved software. Store backup and encryption key **separately**. Confirm the encrypted file exists and can be decrypted by the responsible operator, then securely dispose of intermediate plaintext on the backup host. Do not rely on deleting a file to securely erase it from SSD, swap, temp storage, snapshots or automatic sync. No sensitive data is ever placed in GitHub.

Record metadata only (never passwords): export UTC time, source project ref, PostgreSQL version, CLI version, encrypted backup file size, SHA-256 checksum, encrypted storage location access-controlled to the operator, restore candidate, retention expiry and operator signoff.

## Offline restore drill: separate *isolated* environment only

1. Prefer a **sanitized database copy** when developer-visible; a full unsanitized backup may be restored only by the authorized data operator into a fully isolated access-controlled local or private VM. Never put real user emails or hashes in CI.
2. Prepare a disposable **PostgreSQL 17 compatible Supabase environment**, matching extensions (PostGIS and any active extensions), required roles/auth schema and target version. Read Supabase's official self-hosted restore guide for exact compatibility steps.
3. With the **destination connection string pointing unmistakably to the disposable host**, run the official roles -> schema -> data restore procedure. Never use a production hostname or reference for the restore target. Use `psql --single-transaction --set ON_ERROR_STOP=1` where supported, and audit extension/permission errors. `session_replication_role=replica` is documented for imports but must only be used in the isolated restore instance, not production.
4. Require clean exit status and verify expected schemas (`auth`, `public`, `storage` as applicable), roles/grants, RLS/policies, row counts (only aggregated counts), extensions, triggers, constraints, migration history, and current application state. Do not include personal data in reports.
5. Verify `public.recipes`, `public.recipe_versions`, `public.recipe_catalog_changes` and `public.recipe_version_approvals` are **absent** from the restored baseline (issue #182 scenario). Then test *only in the disposable restored environment* the two reviewed SQL files in order and the recipe catalog publisher/RLS tests. Capture test results, schema diff and timing. Keep production untouched.
6. Prove an independent operator can locate the encrypted archive, decrypt it, and restore it successfully; record measured recovery time (RTO), actual recovery point (RPO), failures and mitigations. If any step fails, **NO-GO** and do not schedule production DDL.
7. Dispose of the restored PII-bearing environment under privacy policy; record deletion and backup retention separately.

## Compare application data on isolated PostgreSQL 17 copies

CI runs `supabase/tests/check_restore.sh` on disposable fixtures. This checks the restored copy before running any further tests against it. It deliberately changes data, RLS and permissions in rolled-back transactions. Never run the shell script on a private backup or hosted database.

On a private recovery host, the SQL file alone can compare two trusted, offline copies derived from the same recovery point. Use a separate trusted reference, such as a consistent source snapshot. Two restores of the same incomplete archive cannot prove the export is complete. The query scans every application table and sorts hashes. Allow local memory and encrypted temporary disk space. Keep the results private. No live service needs to stop for this comparison.

1. Verify the database names, host, local port and access controls on the isolated host. Remove any connection redirection overrides from the environment. Use a local role permitted to view every application row. On each copy run the following, replacing `offline_copy` with the verified local database name.

   ```sh
   psql -h 127.0.0.1 -p 5432 -d offline_copy -XqAt -v ON_ERROR_STOP=1 \
     -c "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" \
     -f supabase/tests/restore_signature.sql -c ROLLBACK
   ```

2. Require a successful exit and exactly one pair of 64-character hex values. Compare both values privately before applying migrations. Fail the recovery check if either differs. The first covers public schema definitions, row security and grants. The second covers the contents of ordinary public tables, including duplicates. Both include the migration ledger if present. A role subject to row security fails the query instead of silently checking a subset.
3. Compare the list of expected objects separately. Managed Auth and Storage, role memberships, extensions, sequence positions, non-public schemas and external services need independent checks. Capture scope, elapsed time and pass or fail. Do not publish row data or the signatures.

## Mandatory evidence (metadata only)

| Field | Current value |
| --- | --- |
| Backup actual export executed | **NO / NOT VERIFIED** |
| Operator and execution time UTC | MISSING |
| PostgreSQL/Supabase CLI versions | MISSING |
| Private encrypted backup locator | MISSING |
| SHA-256 and byte size | MISSING |
| Key separation and access control verified | MISSING |
| Scope: roles/schema/data/auth/storage handling | MISSING |
| **Actual** isolated restore successful | **NO / NOT VERIFIED** |
| Restore logs, schema diff, row counts | MISSING |
| RPO and RTO measurement | MISSING |
| Owner approval for maintenance window | NOT GRANTED |
| Production DDL permission | **NOT GRANTED** |

## What the assistant has validated already

- Supabase project active, Free org, PostgreSQL 17.11; no programmatic backup export/list function available from connector.
- GitHub CI synthetic `pg_dump -Fc` and `pg_restore` to a third disposable PostGIS 17 DB passed on https://github.com/beezelbutt94/App/actions/runs/42415632593. **This is not a production backup.**
- Catalog SQL and security tests passed on disposable source-derived databases.
- Production issue remains open; PR #218 contains code and evidence, **not** production schema changes.

**Hard stop:** do not treat this document, the user's request to prepare a backup, or successful synthetic CI as approval to run production DDL or perform a production PITR restore.

-- Schema signature of the public schema: one row per object class, each a space-separated list of name=hash.
-- Read-only (catalog queries only). Run it on two databases and compare the rows to see what differs:
--   psql -At -F ' | ' -f docs/release/schema_parity_signature.sql
-- Hashes ignore whitespace and the public./extensions. schema prefixes, so the result does not depend on search_path.
-- Privileges are the effective ones of anon (an/n), authenticated (au/u), service_role (sr/s) and koshiyam_scraper (sc/c);
-- letters: r select, a insert, w update, d delete, D truncate, x references, t trigger, +col* a column-level grant only,
-- P execute granted to PUBLIC, U usage. MAINTAIN (PostgreSQL 17) is left out so that versions 16 and 17 compare.
-- How it was used: docs/release/SUPABASE_SCHEMA_PARITY_2026-12-12.md
select 'tables' as class, (
  select string_agg(k || '=' || h, ' ' order by k collate "C") as sig from (select c.relname as k, substr(md5(c.relkind::text || '|' || c.relrowsecurity::text || '|' || c.relforcerowsecurity::text || '|' || string_agg(a.attname || ':' || replace(replace(format_type(a.atttypid, a.atttypmod), 'extensions.', ''), 'public.', '') || ':' || a.attnotnull::text || ':' || coalesce(replace(replace(pg_get_expr(d.adbin, d.adrelid), 'public.', ''), 'extensions.', ''), '') || ':' || a.attidentity::text || ':' || a.attgenerated::text, ',' order by a.attname collate "C")), 1, 6) as h from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where n.nspname = 'public' and c.relkind in ('r','p','v','m') and a.attnum > 0 and not a.attisdropped group by c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity) s
) as signature
union all
select 'constraints' as class, (
  select string_agg(k || '=' || h, ' ' order by k collate "C") as sig from (select c.relname as k, count(*)::text || ':' || substr(md5(string_agg(con.conname || '~' || con.contype::text || '~' || replace(replace(pg_get_constraintdef(con.oid), 'public.', ''), 'extensions.', ''), ';' order by con.conname collate "C")), 1, 6) as h from pg_constraint con join pg_class c on c.oid = con.conrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and con.contype <> 'n' group by c.relname) s
) as signature
union all
select 'indexes' as class, (
  select string_agg(k || '=' || h, ' ' order by k collate "C") as sig from (select indexname as k, substr(md5(replace(replace(indexdef, 'public.', ''), 'extensions.', '')), 1, 6) as h from pg_indexes where schemaname = 'public') s
) as signature
union all
select 'policies' as class, (
  select string_agg(k || '=' || h, ' ' order by k collate "C") as sig from (select tablename || '.' || replace(policyname, ' ', '_') as k, substr(md5(cmd || '|' || permissive || '|' || array_to_string(roles, ',') || '|' || coalesce(replace(replace(regexp_replace(qual, '\s+', '', 'g'), 'public.', ''), 'extensions.', ''), '') || '|' || coalesce(replace(replace(regexp_replace(with_check, '\s+', '', 'g'), 'public.', ''), 'extensions.', ''), '')), 1, 6) as h from pg_policies where schemaname = 'public') s
) as signature
union all
select 'triggers' as class, (
  select string_agg(k || '=' || h, ' ' order by k collate "C") as sig from (select c.relname || '.' || t.tgname as k, substr(md5(replace(replace(pg_get_triggerdef(t.oid), 'public.', ''), 'extensions.', '') || '|' || t.tgenabled::text), 1, 6) as h from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal) s
) as signature
union all
select 'functions' as class, (
  select string_agg(f || '=' || h, ' ' order by f collate "C") as sig from (select p.proname || '(' || replace(replace(replace(pg_get_function_identity_arguments(p.oid), 'extensions.', ''), 'public.', ''), ' ', '_') || ')' as f, substr(md5(regexp_replace(coalesce(nullif(p.prosrc, ''), pg_get_function_sqlbody(p.oid), ''), '\s+', '', 'g') || '|' || p.prosecdef::text || '|' || p.provolatile::text || '|' || coalesce(array_to_string(p.proconfig, ','), '') || '|' || replace(replace(coalesce(pg_get_function_result(p.oid), ''), 'extensions.', ''), 'public.', '')), 1, 6) as h from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')) s
) as signature
union all
select 'types_views_sequences' as class, (
  select coalesce((select string_agg(t.typname || '=' || (select string_agg(e.enumlabel, '/' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid), ' ' order by t.typname collate "C") from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype = 'e'), '') || ' || views: ' || coalesce((select string_agg(c.relname || '=' || substr(md5(regexp_replace(replace(replace(pg_get_viewdef(c.oid), 'public.', ''), 'extensions.', ''), '\s+', '', 'g') || '|' || coalesce(array_to_string(c.reloptions, ','), '')), 1, 6), ' ' order by c.relname collate "C") from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('v','m')), '') || ' || sequences: ' || coalesce((select string_agg(c.relname, ' ' order by c.relname collate "C") from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'S'), '') || ' || domains: ' || coalesce((select string_agg(t.typname, ' ' order by t.typname collate "C") from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype = 'd'), '') as sig
) as signature
union all
select 'table_privileges' as class, (
  select string_agg(k || '=' || v, ' ' order by k collate "C") as sig from (select c.relname as k, (select string_agg(r.short || ':' || (case when has_table_privilege(r.name, c.oid, 'SELECT') then 'r' else '' end) || (case when has_table_privilege(r.name, c.oid, 'INSERT') then 'a' else '' end) || (case when has_table_privilege(r.name, c.oid, 'UPDATE') then 'w' else '' end) || (case when has_table_privilege(r.name, c.oid, 'DELETE') then 'd' else '' end) || (case when has_table_privilege(r.name, c.oid, 'TRUNCATE') then 'D' else '' end) || (case when has_table_privilege(r.name, c.oid, 'REFERENCES') then 'x' else '' end) || (case when has_table_privilege(r.name, c.oid, 'TRIGGER') then 't' else '' end) || (case when has_any_column_privilege(r.name, c.oid, 'SELECT') and not has_table_privilege(r.name, c.oid, 'SELECT') then '+colr' else '' end) || (case when has_any_column_privilege(r.name, c.oid, 'UPDATE') and not has_table_privilege(r.name, c.oid, 'UPDATE') then '+colw' else '' end) || (case when has_any_column_privilege(r.name, c.oid, 'INSERT') and not has_table_privilege(r.name, c.oid, 'INSERT') then '+cola' else '' end), ',' order by r.ord) from (values (1, 'anon', 'an'), (2, 'authenticated', 'au'), (3, 'service_role', 'sr'), (4, 'koshiyam_scraper', 'sc')) r(ord, name, short) where exists (select 1 from pg_roles pr where pr.rolname = r.name)) as v from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p','v','m')) s
) as signature
union all
select 'function_privileges' as class, (
  select string_agg(k || '=' || v, ' ' order by k collate "C") as sig from (select p.proname || '(' || p.pronargs::text || ')' as k, (select coalesce(string_agg(r.short, '' order by r.ord), '-') from (values (0, 'public', 'P'), (1, 'anon', 'n'), (2, 'authenticated', 'u'), (3, 'service_role', 's'), (4, 'koshiyam_scraper', 'c')) r(ord, name, short) where (r.name = 'public' and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')) or (r.name <> 'public' and exists (select 1 from pg_roles pr where pr.rolname = r.name) and has_function_privilege(r.name, p.oid, 'EXECUTE'))) as v from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')) s
) as signature
union all
select 'sequence_privileges' as class, (
  select string_agg(k || '=' || v, ' ' order by k collate "C") as sig from (select c.relname as k, (select string_agg(r.short || ':' || (case when has_sequence_privilege(r.name, c.oid, 'USAGE') then 'U' else '' end) || (case when has_sequence_privilege(r.name, c.oid, 'SELECT') then 'r' else '' end) || (case when has_sequence_privilege(r.name, c.oid, 'UPDATE') then 'w' else '' end), ',' order by r.ord) from (values (1, 'anon', 'an'), (2, 'authenticated', 'au'), (3, 'service_role', 'sr'), (4, 'koshiyam_scraper', 'sc')) r(ord, name, short) where exists (select 1 from pg_roles pr where pr.rolname = r.name)) as v from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'S') s
) as signature;

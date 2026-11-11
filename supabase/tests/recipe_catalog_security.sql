-- Disposable PostgreSQL/PostGIS fixture. No production access or writes.
-- Verify that each catalog table is protected and client-exposed privileges are minimal.
do $$
declare
  t text;
  all_tables text[] := array[
    'recipes','recipe_versions','recipe_ingredients','recipe_steps',
    'recipe_nutrition','ingredient_measure_conversions',
    'product_ingredient_match_candidates','product_label_evidence',
    'recipe_catalog_control','recipe_catalog_changes',
    'recipe_version_approvals','recipe_catalog_retirements'
  ];
  auth_readable text[] := array[
    'recipes','recipe_versions','recipe_ingredients','recipe_steps','recipe_nutrition',
    'ingredient_measure_conversions','product_label_evidence',
    'recipe_catalog_control','recipe_catalog_changes'
  ];
  pol_count integer;
begin
  foreach t in array all_tables loop
    if not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = t and c.relkind in ('r','p')
        and c.relrowsecurity
    ) then
      raise exception 'missing RLS-enabled catalog table: %', t;
    end if;
    if has_table_privilege('anon',format('public.%I',t),'SELECT')
       or has_table_privilege('anon',format('public.%I',t),'INSERT')
       or has_table_privilege('anon',format('public.%I',t),'UPDATE')
       or has_table_privilege('anon',format('public.%I',t),'DELETE') then
      raise exception 'anonymous role can access catalog table %',t;
    end if;
    if has_table_privilege('authenticated',format('public.%I',t),'INSERT')
       or has_table_privilege('authenticated',format('public.%I',t),'UPDATE')
       or has_table_privilege('authenticated',format('public.%I',t),'DELETE') then
      raise exception 'authenticated client can mutate catalog table %',t;
    end if;
    if has_table_privilege('authenticated',format('public.%I',t),'SELECT')
         <> (t = any(auth_readable)) then
      raise exception 'authenticated SELECT privilege mismatch on %',t;
    end if;
    if not has_table_privilege('service_role',format('public.%I',t),'SELECT') then
      raise exception 'service role missing catalog read permission on %',t;
    end if;
    select count(*) into pol_count
      from pg_policies where schemaname='public' and tablename=t
        and (cmd='ALL' or cmd in ('INSERT','UPDATE','DELETE'))
        and (roles @> array['authenticated']::name[]
             or roles @> array['anon']::name[]
             or roles @> array['public']::name[]);
    if pol_count > 0 then
      raise exception 'unreviewed client write policy on catalog table %',t;
    end if;
  end loop;
  if not has_function_privilege('service_role','public.recipe_publish_reviewed_version(uuid)','EXECUTE')
      or not has_function_privilege('service_role','public.recipe_retire(uuid,uuid,text)','EXECUTE') then
    raise exception 'service role cannot execute reviewed publisher and retirement';
  end if;
  if has_function_privilege('anon','public.recipe_publish_reviewed_version(uuid)','EXECUTE')
      or has_function_privilege('authenticated','public.recipe_publish_reviewed_version(uuid)','EXECUTE')
      or has_function_privilege('anon','public.recipe_retire(uuid,uuid,text)','EXECUTE')
      or has_function_privilege('authenticated','public.recipe_retire(uuid,uuid,text)','EXECUTE') then
    raise exception 'catalog publishing exposed to Data API client';
  end if;
  if exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in
      ('recipe_publish_reviewed_version','recipe_retire')
      and p.prosecdef
  ) then
    raise exception 'catalog publisher/retirement must remain SECURITY INVOKER';
  end if;
end;
$$;
select 'recipe catalog security: ok';

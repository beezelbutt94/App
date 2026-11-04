-- Operation Shield regression checks: client roles get only the writes the app needs, and the store-location RPC
-- survives hostile coordinates. Prints "shield: ok" or fails.
\set ON_ERROR_STOP on
begin;
do $$
declare t text;
begin
  -- No client role may truncate or freely write a table; RLS does not cover TRUNCATE.
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' loop
    if has_table_privilege('anon', format('public.%I', t), 'INSERT,UPDATE,DELETE,TRUNCATE') then
      raise exception 'anon can write public.%', t;
    end if;
    if has_table_privilege('authenticated', format('public.%I', t), 'TRUNCATE') then
      raise exception 'authenticated can truncate public.%', t;
    end if;
    if t not in ('preferences', 'consents')
       and has_table_privilege('authenticated', format('public.%I', t), 'INSERT,UPDATE,DELETE') then
      raise exception 'authenticated can write public.%', t;
    end if;
  end loop;
  -- Quota and trial columns are server-only.
  if has_column_privilege('authenticated', 'public.profiles', 'free_plans_used', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'has_used_trial', 'UPDATE')
     or has_column_privilege('authenticated', 'public.grocery_items', 'cost_eur', 'UPDATE') then
    raise exception 'a server-only column is client-writable';
  end if;
  -- Hostile coordinates return nothing instead of raising.
  if (select count(*) from public.nearest_stores(999, -999)) <> 0
     or (select count(*) from public.nearest_stores('NaN', 'Infinity')) <> 0
     or (select count(*) from public.nearest_stores(null, null, null, null)) <> 0 then
    raise exception 'nearest_stores accepted invalid coordinates';
  end if;
  if public.haversine_km(90, 0, -90, 0) is null then raise exception 'antipodal distance failed'; end if;
  -- Blast radius of the price job's role: ingestion tables only, nothing about people or money.
  foreach t in array array['profiles', 'preferences', 'menus', 'grocery_items', 'subscriptions', 'stripe_events',
                           'support_tickets', 'consents', 'app_admins', 'household_members', 'trial_claims'] loop
    if has_table_privilege('koshiyam_scraper', format('public.%I', t), 'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'the price job role can access public.%', t;
    end if;
  end loop;
  if not has_table_privilege('koshiyam_scraper', 'public.prices', 'INSERT')
     or has_table_privilege('koshiyam_scraper', 'public.stores', 'DELETE')
     or has_function_privilege('koshiyam_scraper', 'public.billing_secret(text)', 'EXECUTE')
     or has_function_privilege('koshiyam_scraper', 'public.scraper_secret(text)', 'EXECUTE')
     or (select rolbypassrls or rolsuper from pg_roles where rolname = 'koshiyam_scraper') then
    raise exception 'the price job role has the wrong privileges';
  end if;
  begin
    perform public.scraper_secret('stripe_secret_key');
    raise exception 'scraper_secret returned a secret outside its allowlist';
  exception when insufficient_privilege then null;
  end;
end $$;
select 'shield: ok';
rollback;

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
    -- Community writes are intentionally RLS-gated and column-scoped; see community_media.sql.
    if t not in ('preferences', 'consents', 'forum_posts', 'forum_replies', 'forum_reports', 'media_library', 'personal_recipe_drafts', 'loyalty_cards', 'recipe_pins')
       and has_table_privilege('authenticated', format('public.%I', t), 'INSERT,UPDATE,DELETE') then
      raise exception 'authenticated can write public.%', t;
    end if;
  end loop;
  -- Wallet writes are intentional but ownership and challenge capabilities remain server-controlled.
  if not (select relrowsecurity from pg_class where oid='public.loyalty_cards'::regclass)
    or not exists(select from pg_policies where schemaname='public' and tablename='loyalty_cards' and qual is not null and with_check is not null)
    or has_column_privilege('authenticated','public.loyalty_cards','owner_id','UPDATE')
    or has_table_privilege('anon','public.loyalty_cards','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated','public.device_pairings','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('anon','public.device_pairings','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('koshiyam_scraper','public.device_pairings','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('koshiyam_scraper','public.loyalty_cards','SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'wallet or pairing permissions are unsafe';
  end if;
  -- Private drafts may be written only within strict per-owner RLS. Privileged metadata is immutable.
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='personal_recipe_drafts') then
    if not (select relrowsecurity from pg_class where oid='public.personal_recipe_drafts'::regclass)
      or (select count(*) from pg_policies where schemaname='public' and tablename='personal_recipe_drafts') < 4
      or has_column_privilege('authenticated','public.personal_recipe_drafts','owner_id','UPDATE')
      or has_column_privilege('authenticated','public.personal_recipe_drafts','status','UPDATE')
      or has_column_privilege('authenticated','public.personal_recipe_drafts','allergy_verification','UPDATE')
      or has_table_privilege('anon','public.personal_recipe_drafts','SELECT,INSERT,UPDATE,DELETE')
      or has_table_privilege('koshiyam_scraper','public.personal_recipe_drafts','SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'private recipe draft permissions or RLS are unsafe';
    end if;
  end if;
  -- Recipe pins are user-owned, writable only through RLS. No UPDATE/TRUNCATE grants.
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='recipe_pins') then
    if not (select relrowsecurity from pg_class where oid='public.recipe_pins'::regclass)
      or (select count(*) from pg_policies where schemaname='public' and tablename='recipe_pins') < 3
      or has_table_privilege('authenticated','public.recipe_pins','UPDATE,TRUNCATE')
      or not has_table_privilege('authenticated','public.recipe_pins','SELECT,INSERT,DELETE')
      or has_table_privilege('anon','public.recipe_pins','SELECT,INSERT,UPDATE,DELETE')
      or has_table_privilege('koshiyam_scraper','public.recipe_pins','SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'recipe pins permissions or RLS are unsafe';
    end if;
  end if;
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='recipe_operational_tags') then
    if not (select relrowsecurity from pg_class where oid='public.recipe_operational_tags'::regclass)
      or has_table_privilege('authenticated','public.recipe_operational_tags','INSERT,UPDATE,DELETE,TRUNCATE')
      or has_table_privilege('anon','public.recipe_operational_tags','SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'operational tag permissions or RLS are unsafe';
    end if;
  end if;
  -- Quota and trial columns are server-only.
  -- Protect immutable community user content and report reason; moderators update status only.
  if has_column_privilege('authenticated', 'public.forum_posts', 'body', 'UPDATE')
     or has_column_privilege('authenticated', 'public.forum_posts', 'author_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.forum_replies', 'body', 'UPDATE')
     or has_column_privilege('authenticated', 'public.forum_reports', 'reason', 'UPDATE')
     or has_table_privilege('authenticated', 'public.forum_posts', 'DELETE')
     or has_table_privilege('authenticated', 'public.forum_replies', 'DELETE')
     or has_table_privilege('authenticated', 'public.forum_reports', 'DELETE') then
    raise exception 'community content or reports are client mutable beyond limited grants';
  end if;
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
                           'support_tickets', 'consents', 'app_admins', 'household_members', 'trial_claims',
                           'forum_posts', 'forum_replies', 'forum_reports', 'media_library'] loop
    if has_table_privilege('koshiyam_scraper', format('public.%I', t), 'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'the price job role can access public.%', t;
    end if;
  end loop;
  if not has_table_privilege('koshiyam_scraper', 'public.prices', 'INSERT')
     or has_table_privilege('koshiyam_scraper', 'public.stores', 'DELETE')
     or has_function_privilege('koshiyam_scraper', 'public.billing_secret(text)', 'EXECUTE')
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

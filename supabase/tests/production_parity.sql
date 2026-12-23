\set ON_ERROR_STOP on
-- A clean replay must end with what production has, wherever the code depends on it:
--   1. the four migrations recovered from production's ledger on 12 December 2026 (20261104152337, 20261105043718,
--      20261105175439, 20261106205504);
--   2. the planner's price read on the older current_offers that production still has (15 columns).
-- Run after the migrations on a disposable database; everything rolls back.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000e601', 'marker-a@example.invalid'),
  ('00000000-0000-4000-8000-00000000e602', 'marker-b@example.invalid'),
  ('00000000-0000-4000-8000-00000000e603', 'favourites@example.invalid'),
  ('00000000-0000-4000-8000-00000000e604', 'someone-else@example.invalid');
insert into public.profiles (id, email) values
  ('00000000-0000-4000-8000-00000000e601', 'marker-a@example.invalid'),
  ('00000000-0000-4000-8000-00000000e602', 'marker-b@example.invalid'),
  ('00000000-0000-4000-8000-00000000e603', 'favourites@example.invalid'),
  ('00000000-0000-4000-8000-00000000e604', 'someone-else@example.invalid')
on conflict (id) do nothing;

-- ------------------------------------------------------------ the price job cannot read provider credentials
do $$
declare r text;
begin
  foreach r in array array['koshiyam_scraper', 'anon', 'authenticated'] loop
    if has_function_privilege(r, 'public.scraper_secret(text)', 'EXECUTE') then
      raise exception 'scraper_secret is callable by %', r;
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------ regional reference prices: the server only
do $$
declare r text; p text;
begin
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.regional_reference_prices'::regclass) then
    raise exception 'RLS missing for regional_reference_prices';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'regional_reference_prices') then
    raise exception 'regional_reference_prices has a policy that opens it to a client role';
  end if;
  foreach r in array array['anon', 'authenticated', 'koshiyam_scraper'] loop
    foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
      if has_table_privilege(r, 'public.regional_reference_prices', p) then
        raise exception '% holds % on regional_reference_prices', r, p;
      end if;
    end loop;
  end loop;
  if has_sequence_privilege('koshiyam_scraper', 'public.regional_reference_prices_id_seq', 'USAGE') then
    raise exception 'the price job can advance the regional_reference_prices sequence';
  end if;
  foreach p in array array['SELECT', 'INSERT', 'UPDATE'] loop
    if not has_table_privilege('service_role', 'public.regional_reference_prices', p) then
      raise exception 'the server role lacks % on regional_reference_prices', p;
    end if;
  end loop;
end $$;

insert into public.regional_reference_prices
  (ingredient_id, region_name, city_name, price_eur_per_unit, observed_on, source, source_url, source_unit, sample_count)
values ('potatoes', 'София-град', 'София', 0.8500, date '2026-10-01', 'foodprice_bg', 'https://foodprice.bg/potatoes', 'kg', 3);
do $$
begin
  if (select verified from public.regional_reference_prices where ingredient_id = 'potatoes') then
    raise exception 'a new reference price counts as verified before anyone checked it';
  end if;
  begin
    insert into public.regional_reference_prices
      (ingredient_id, region_name, city_name, price_eur_per_unit, observed_on, source, source_url, source_unit, sample_count)
    values ('potatoes', 'София-град', 'София', 0.9000, date '2026-10-01', 'foodprice_bg', 'https://foodprice.bg/potatoes', 'kg', 1);
    raise exception 'the same observation was stored twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.regional_reference_prices
      (ingredient_id, region_name, city_name, price_eur_per_unit, observed_on, source, source_url, source_unit, sample_count)
    values ('potatoes', 'Варна', 'Варна', 0.9000, date '2026-10-01', 'foodprice_bg', 'http://foodprice.bg/potatoes', 'kg', 1);
    raise exception 'a source address without https was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.regional_reference_prices
      (ingredient_id, region_name, city_name, price_eur_per_unit, observed_on, source, source_url, source_unit, sample_count)
    values ('potatoes', 'Варна', 'Варна', 0.9000, date '2026-10-01', 'foodprice_bg', 'https://user@foodprice.bg/potatoes', 'kg', 1);
    raise exception 'a source address carrying credentials was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.regional_reference_prices
      (ingredient_id, region_name, city_name, price_eur_per_unit, observed_on, source, source_url, source_unit, sample_count)
    values ('potatoes', 'Варна', 'Варна', 0.9000, date '2026-10-01', 'a_shop', 'https://foodprice.bg/potatoes', 'kg', 1);
    raise exception 'an unknown source was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.regional_reference_prices
      (ingredient_id, region_name, city_name, price_eur_per_unit, observed_on, source, source_url, source_unit, sample_count)
    values ('potatoes', 'Варна', 'Варна', 0, date '2026-10-01', 'foodprice_bg', 'https://foodprice.bg/potatoes', 'kg', 1);
    raise exception 'a price of zero was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.regional_reference_prices
      (ingredient_id, region_name, city_name, price_eur_per_unit, observed_on, source, source_url, source_unit, sample_count)
    values ('no_such_ingredient', 'Варна', 'Варна', 0.9000, date '2026-10-01', 'foodprice_bg', 'https://foodprice.bg/x', 'kg', 1);
    raise exception 'a price for an ingredient outside the catalogue was accepted';
  exception when foreign_key_violation then null;
  end;
end $$;

-- ------------------------------------------------------------ every administrator row carries its own marker
do $$
begin
  if has_table_privilege('anon', 'public.app_admins', 'SELECT') or has_table_privilege('authenticated', 'public.app_admins', 'SELECT') then
    raise exception 'a client role can read app_admins and its staff markers';
  end if;
  begin
    insert into public.app_admins (user_id) values ('00000000-0000-4000-8000-00000000e601');
    raise exception 'an administrator row without a staff marker was accepted';
  exception when not_null_violation then null;
  end;
  insert into public.app_admins (user_id, staff_marker) values ('00000000-0000-4000-8000-00000000e601', 'KYM-TEST-E601');
  begin
    insert into public.app_admins (user_id, staff_marker) values ('00000000-0000-4000-8000-00000000e602', 'KYM-TEST-E601');
    raise exception 'two administrators share one staff marker';
  exception when unique_violation then null;
  end;
  if not public.is_app_admin('00000000-0000-4000-8000-00000000e601') or public.is_app_admin('00000000-0000-4000-8000-00000000e602') then
    raise exception 'the marker changed who counts as an administrator';
  end if;
end $$;

-- ------------------------------------------------------------ favourite products on the settings row
-- Supabase's default privileges (row level security does the filtering); the auth stub does not grant them.
grant select, insert, update on public.preferences to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e603', true);
do $$
declare got text[]; seen int;
begin
  insert into public.preferences (user_id, budget_eur) values ('00000000-0000-4000-8000-00000000e603', 55);
  -- The read the website's settings route makes before every save.
  select preferred_ingredients into got from
    (select updated_at, diet, diet_groups, preferred_ingredients from public.preferences
      where user_id = '00000000-0000-4000-8000-00000000e603') own;
  if got is distinct from '{}'::text[] then raise exception 'preferred_ingredients does not start as an empty list'; end if;
  update public.preferences set preferred_ingredients = array['potatoes', 'rice']
   where user_id = '00000000-0000-4000-8000-00000000e603';
  select cardinality(preferred_ingredients) into seen from public.preferences where user_id = '00000000-0000-4000-8000-00000000e603';
  if seen is distinct from 2 then raise exception 'favourite products were not saved'; end if;
  update public.preferences set preferred_ingredients = (select array_agg('item_' || g) from generate_series(1, 200) g)
   where user_id = '00000000-0000-4000-8000-00000000e603';
  begin
    update public.preferences set preferred_ingredients = (select array_agg('item_' || g) from generate_series(1, 201) g)
     where user_id = '00000000-0000-4000-8000-00000000e603';
    raise exception 'more than 200 favourite products were accepted';
  exception when check_violation then null;
  end;
end $$;
-- Another account sees none of it.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e604', true);
do $$
begin
  if exists (select 1 from public.preferences where user_id = '00000000-0000-4000-8000-00000000e603') then
    raise exception 'one account can read another account''s favourite products';
  end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);

-- ------------------------------------------------------------ the planner's price read on production's shape
insert into public.stores (id, chain_code, external_id, name, city) values
  ('00000000-0000-4000-8000-00000000e6a1', 'kaufland', 'parity-store-1', 'Parity store', 'София');
insert into public.products (id, chain_code, external_code, raw_name, ingredient_id, pack_size, pack_unit, sold_by_weight) values
  ('00000000-0000-4000-8000-00000000e6b1', 'kaufland', 'parity-p1', 'Картофи на кг', 'potatoes', 1, 'kg', true),
  ('00000000-0000-4000-8000-00000000e6b2', 'kaufland', 'parity-p2', 'Ориз 1 кг', 'rice', 1, 'kg', false);
insert into public.prices (product_id, price_eur, valid_from, source) values
  ('00000000-0000-4000-8000-00000000e6b1', 1.20, current_date, 'kzp_open_data'),
  ('00000000-0000-4000-8000-00000000e6b2', 2.40, current_date, 'kzp_open_data');
do $$
declare n int; flags text;
begin
  select count(*), string_agg(raw_name || '=' || sold_by_weight::text, ',' order by raw_name) into n, flags
    from public.current_offers_v2(array['00000000-0000-4000-8000-00000000e6a1']::uuid[], current_date);
  if n <> 2 or flags is distinct from 'Картофи на кг=true,Ориз 1 кг=false' then
    raise exception 'current_offers_v2 is wrong on the replayed current_offers (% rows: %)', n, flags;
  end if;
end $$;
-- Production never got the 16-column current_offers of 20261101000200: its function returns 15 columns, without
-- sold_by_weight (read from production on 12 December 2026; same rules, including the Kaufland offer rule).
-- Menus are priced through current_offers_v2, so it has to work on that function as well.
drop function public.current_offers(uuid[], date);
create function public.current_offers(p_store_ids uuid[], p_on date default current_date)
returns table(product_id uuid, store_id uuid, chain_code text, ingredient_id text, raw_name text, pack_size numeric,
              pack_unit text, is_low_quality boolean, quality_score smallint, price_eur numeric, promo_price_eur numeric,
              valid_to date, source public.price_source, observed_at timestamptz, loyalty_price_eur numeric)
language sql stable
set search_path to 'public'
as $function$
  with target_stores as (
    select s.id, s.chain_code from public.stores s where s.id = any (p_store_ids)
  ),
  candidates as (
    select pr.product_id, ts.id as store_id, p.chain_code, p.ingredient_id, p.raw_name, p.pack_size,
           p.pack_unit, p.is_low_quality, p.quality_score, pr.price_eur, pr.promo_price_eur,
           pr.valid_to, pr.source, pr.observed_at, pr.loyalty_price_eur,
           row_number() over (
             partition by pr.product_id, ts.id
             order by (pr.store_id is not null) desc, pr.valid_from desc, pr.observed_at desc
           ) as rn
    from target_stores ts
    join public.products p on p.chain_code = ts.chain_code and p.ingredient_id is not null
    join public.prices pr on pr.product_id = p.id
      and (pr.store_id = ts.id or pr.store_id is null)
      and pr.valid_from <= p_on
      and (pr.valid_to is null or pr.valid_to >= p_on)
      and (pr.valid_from >= p_on - 14 or (p.chain_code = 'kaufland' and pr.source = 'scraper' and pr.valid_to is not null))
      and not pr.quarantined
  )
  select product_id, store_id, chain_code, ingredient_id, raw_name, pack_size, pack_unit,
         is_low_quality, quality_score, price_eur, promo_price_eur, valid_to, source, observed_at,
         loyalty_price_eur
  from candidates where rn = 1;
$function$;
do $$
declare n int; flags text;
begin
  select count(*), string_agg(raw_name || '=' || sold_by_weight::text, ',' order by raw_name) into n, flags
    from public.current_offers_v2(array['00000000-0000-4000-8000-00000000e6a1']::uuid[], current_date);
  if n <> 2 or flags is distinct from 'Картофи на кг=true,Ориз 1 кг=false' then
    raise exception 'current_offers_v2 is wrong on production''s current_offers (% rows: %)', n, flags;
  end if;
end $$;

select 'production parity: ok';
rollback;

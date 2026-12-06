-- Optional. Apply with psql -1 after approval. Adds private receipts. Existing RLS and tables are unchanged.
-- Read this token BEFORE loading planner inputs. Row versions catch changes even
-- if another writer later restores the original values. It is a conflict guard,
-- not authorization. Both functions are invoker-rights and service-role only.
create or replace function public.meal_swap_token_v1(p_user uuid, p_menu uuid)
returns text language plpgsql stable security invoker set search_path = pg_catalog as $$
begin
  -- Check the dependency with the caller's real rights before any planner
  -- work. This proposal never changes privileges on existing functions.
  if not has_function_privilege(current_user, 'public.has_active_subscription(uuid)', 'execute') then
    raise exception using errcode='42501', message='Swap subscription check unavailable';
  end if;
  return (select encode(sha256(convert_to(jsonb_build_array(m.id, m.xmin::text, m.ctid::text, p.xmin::text, p.ctid::text,
    (select jsonb_agg(jsonb_build_array(g.id,g.xmin::text,g.ctid::text) order by g.id)
     from public.grocery_items g where g.menu_id=m.id),
    (select max(s.id) from public.menu_swaps s where s.menu_id=m.id)
  )::text,'UTF8')), 'hex')
  from public.menus m join public.preferences p on p.user_id=m.user_id
  where m.id=p_menu and m.user_id=p_user and m.status='ready');
end $$;
revoke all on function public.meal_swap_token_v1(uuid,uuid) from public, anon, authenticated;
grant execute on function public.meal_swap_token_v1(uuid,uuid) to service_role;

create or replace function public.commit_meal_swap_v1(
  p_user uuid, p_menu uuid, p_token text, p_add jsonb, p_drop uuid[], p_menu_update jsonb, p_audit jsonb
) returns integer language plpgsql security invoker set search_path=pg_catalog as $$
declare
  target public.menus;
  cap integer;
  used integer;
  removed integer;
  actual numeric;
  regular numeric;
  old_total numeric;
  lines integer;
begin
  -- Serialize all enabled swaps for this user to enforce the rolling daily
  -- limit across different menus. READ COMMITTED takes fresh statement snapshots.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Read committed required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('swap:' || p_user::text, 0));
  select * into target from public.menus
    where id=p_menu and user_id=p_user and status='ready' for update;
  if not found then raise exception using errcode='PT409', message='Menu unavailable'; end if;
  perform 1 from public.preferences where user_id=p_user for share;
  perform 1 from public.grocery_items where menu_id=p_menu order by id for update;
  if p_token is null or public.meal_swap_token_v1(p_user,p_menu) is distinct from p_token
     or exists(select from public.grocery_items where menu_id=p_menu and user_id<>p_user) then
    raise exception using errcode='PT409', message='Swap inputs changed';
  end if;

  cap := case when public.has_active_subscription(p_user) then 20 else 3 end;
  select count(*) into used from public.menu_swaps where user_id=p_user and menu_id=p_menu;
  if used>=cap then
    if cap=3 then raise exception using errcode='PT402', message='Subscription required'; end if;
    raise exception using errcode='PT429', message='Menu limit reached';
  end if;
  if (select count(*) from public.menu_swaps where user_id=p_user
      and created_at>=clock_timestamp()-interval '24 hours')>=30 then
    raise exception using errcode='PT429', message='Daily limit reached';
  end if;
  if jsonb_typeof(p_add) is distinct from 'array' or p_drop is null
     or jsonb_typeof(p_menu_update->'plan'->'days') is distinct from 'array'
     or jsonb_typeof(p_menu_update->'plan'->'recipes') is distinct from 'array'
     or jsonb_typeof(p_menu_update->'cost_breakdown'->'lines') is distinct from 'array'
     or p_menu_update->'plan'=target.plan
     or jsonb_typeof(p_audit) is distinct from 'object' then
    raise exception 'Invalid swap';
  end if;
  select coalesce(sum(cost_eur),0) into old_total from public.grocery_items where menu_id=p_menu;
  delete from public.grocery_items where menu_id=p_menu and user_id=p_user and id=any(p_drop) and not checked;
  get diagnostics removed = row_count;
  if removed <> cardinality(p_drop) then
    raise exception using errcode='PT409', message='Grocery items changed';
  end if;
  insert into public.grocery_items (
    menu_id,user_id,ingredient_id,product_id,store_id,display_name,sold_by_weight,trip,shop_on,
    packs,pack_size,quantity_needed,unit,unit_price_eur,cost_eur,regular_cost_eur,is_promo,
    loyalty_unit_price_eur,risk,cook_by,category,price_source
  )
  select p_menu,p_user,g.ingredient_id,g.product_id,g.store_id,g.display_name,g.sold_by_weight,g.trip,g.shop_on,
    g.packs,g.pack_size,g.quantity_needed,g.unit,g.unit_price_eur,g.cost_eur,g.regular_cost_eur,g.is_promo,
    g.loyalty_unit_price_eur,g.risk,g.cook_by,g.category,g.price_source
  from jsonb_populate_recordset(null::public.grocery_items,p_add) g;

  select count(*),coalesce(sum(cost_eur),0),coalesce(sum(regular_cost_eur),0)
    into lines,actual,regular from public.grocery_items where menu_id=p_menu;
  if actual>target.budget_eur or actual<0
     or actual is distinct from (p_menu_update->>'total_cost_eur')::numeric
     or regular is distinct from (p_menu_update->>'regular_cost_eur')::numeric
     or actual is distinct from (p_menu_update->'cost_breakdown'->>'total_eur')::numeric
     or lines <> jsonb_array_length(p_menu_update->'cost_breakdown'->'lines') then
    raise exception 'Basket totals changed';
  end if;
  update public.menus set plan=p_menu_update->'plan',cost_breakdown=p_menu_update->'cost_breakdown',
    total_cost_eur=actual,regular_cost_eur=regular,savings_eur=regular-actual where id=p_menu;
  insert into public.menu_swaps(menu_id,user_id,day,meal_index,reason,old_recipe_name,new_recipe_name,
    old_difficulty,new_difficulty,extra_cost_eur,created_at)
    select p_menu,p_user,a.day,a.meal_index,a.reason,a.old_recipe_name,a.new_recipe_name,
      a.old_difficulty,a.new_difficulty,actual-old_total,clock_timestamp()
    from jsonb_populate_record(null::public.menu_swaps,p_audit) a;
  return cap-used-1;
end $$;
revoke all on function public.commit_meal_swap_v1(uuid,uuid,text,jsonb,uuid[],jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.commit_meal_swap_v1(uuid,uuid,text,jsonb,uuid[],jsonb,jsonb) to service_role;

-- One private receipt per committed request. No recipe or preference snapshot.
-- Authentication and the command fingerprint are supplied only by the API.
create table if not exists public.meal_swap_receipts_v2 (
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  menu_id uuid not null references public.menus(id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  primary key(user_id,request_id)
);
create index if not exists meal_swap_receipts_v2_menu_idx on public.meal_swap_receipts_v2(menu_id);
alter table public.meal_swap_receipts_v2 enable row level security;
revoke all on public.meal_swap_receipts_v2 from public, anon, authenticated, service_role;
grant select, insert on public.meal_swap_receipts_v2 to service_role;

create or replace function public.meal_swap_applied_v2(
  p_user uuid, p_menu uuid, p_request uuid, p_fingerprint text
) returns boolean language plpgsql stable security invoker set search_path=pg_catalog as $$
declare
  saved public.meal_swap_receipts_v2;
begin
  if p_request is null or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid request';
  end if;
  if not exists(select from public.menus where user_id=p_user and id=p_menu) then
    raise exception using errcode='PT409', message='Menu unavailable';
  end if;
  select * into saved from public.meal_swap_receipts_v2 where user_id=p_user and request_id=p_request;
  if not found then return false; end if;
  if saved.menu_id<>p_menu or saved.fingerprint<>p_fingerprint then
    raise exception using errcode='PT409', message='Swap request changed';
  end if;
  return true;
end $$;
revoke all on function public.meal_swap_applied_v2(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.meal_swap_applied_v2(uuid,uuid,uuid,text) to service_role;

create or replace function public.commit_meal_swap_v2(
  p_user uuid, p_menu uuid, p_request uuid, p_fingerprint text,
  p_token text, p_add jsonb, p_drop uuid[], p_menu_update jsonb, p_audit jsonb
) returns integer language plpgsql security invoker set search_path=pg_catalog as $$
declare
  remaining integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Read committed required';
  end if;
  -- A concurrent duplicate can pass the initial read. Check again with the
  -- same per-user transaction lock as v1, before validating a stale token.
  perform pg_advisory_xact_lock(hashtextextended('swap:' || p_user::text, 0));
  if public.meal_swap_applied_v2(p_user,p_menu,p_request,p_fingerprint) then
    return -1; -- Acknowledgement only. Never return the losing planner's dish.
  end if;
  remaining := public.commit_meal_swap_v1(p_user,p_menu,p_token,p_add,p_drop,p_menu_update,p_audit);
  insert into public.meal_swap_receipts_v2(user_id,request_id,menu_id,fingerprint)
    values(p_user,p_request,p_menu,p_fingerprint);
  return remaining;
end $$;
revoke all on function public.commit_meal_swap_v2(uuid,uuid,uuid,text,text,jsonb,uuid[],jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.commit_meal_swap_v2(uuid,uuid,uuid,text,text,jsonb,uuid[],jsonb,jsonb) to service_role;

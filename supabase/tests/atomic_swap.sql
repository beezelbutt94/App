\set ON_ERROR_STOP on
begin;
\ir ../optional/atomic_swap.sql
\ir ../optional/atomic_swap.sql
-- Tests run inside a disposable CI database after auth_stub and migrations.
grant select,update on public.preferences,public.menus to service_role;
grant select,insert,update,delete on public.grocery_items to service_role;
grant select,insert on public.menu_swaps to service_role;
grant select on public.subscriptions,public.profiles,public.ingredients to service_role;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000ff11','swap-fixture@example.test');
insert into public.profiles(id,email) values ('00000000-0000-0000-0000-00000000ff11','swap-fixture@example.test')
on conflict(id) do nothing;
insert into public.preferences(user_id,budget_eur) values ('00000000-0000-0000-0000-00000000ff11',10);
insert into public.menus(id,user_id,start_date,days,budget_eur,household_portions,status,plan)
values ('00000000-0000-0000-0000-00000000ff12','00000000-0000-0000-0000-00000000ff11',current_date,1,10,1,'ready','{}');
-- Emulate missing effective rights in a synthetic fixture only. Neither
-- this revocation nor the following narrow grant survives the rollback.
revoke execute on function public.has_active_subscription(uuid) from public,service_role;
set local role service_role;
do $$ begin
  begin
    perform public.meal_swap_token_v1('00000000-0000-0000-0000-00000000ff11',
      '00000000-0000-0000-0000-00000000ff12');
    raise exception 'Preflight ignored missing subscription privilege';
  exception when insufficient_privilege then
    if sqlerrm <> 'Swap subscription check unavailable' then raise; end if;
  end;
end $$;
reset role;
grant execute on function public.has_active_subscription(uuid) to service_role;
set local role service_role;
do $$
declare
  u uuid := '00000000-0000-0000-0000-00000000ff11';
  m uuid := '00000000-0000-0000-0000-00000000ff12';
  token text;
  request_id uuid := gen_random_uuid();
  fingerprint text := repeat('a',64);
  item uuid;
  fn text;
  delta jsonb := '{"plan":{"days":[{"day":0}],"recipes":[{"id":"new"}]},
    "total_cost_eur":1,"regular_cost_eur":1,"cost_breakdown":{"total_eur":1,"lines":[{}]}}';
  rec jsonb := '{"day":0,"meal_index":0,"reason":"dislike_taste","old_recipe_name":"a","new_recipe_name":"b"}';
  additions jsonb;
begin
  foreach fn in array array['public.meal_swap_token_v1(uuid,uuid)',
      'public.commit_meal_swap_v1(uuid,uuid,text,jsonb,uuid[],jsonb,jsonb)',
      'public.meal_swap_applied_v2(uuid,uuid,uuid,text)',
      'public.commit_meal_swap_v2(uuid,uuid,uuid,text,text,jsonb,uuid[],jsonb,jsonb)'] loop
    if has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute') then
      raise exception 'Browser execution granted';
    end if;
  end loop;
  token := public.meal_swap_token_v1(u,m);
  if token is null or public.meal_swap_token_v1(m,m) is not null then raise exception 'Wrong owner'; end if;
  update public.preferences set excluded_ingredients=array['tofu'] where user_id=u;
  begin
    perform public.commit_meal_swap_v1(u,m,token,'[]','{}',delta,rec);
    raise exception 'Stale preferences accepted';
  exception when sqlstate 'PT409' then null; end;
  token := public.meal_swap_token_v1(u,m);
  if has_table_privilege('anon','public.meal_swap_receipts_v2','SELECT,INSERT,UPDATE,DELETE')
     or has_table_privilege('authenticated','public.meal_swap_receipts_v2','SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Browser access to receipts';
  end if;
  additions := jsonb_build_array(jsonb_build_object(
    'ingredient_id',(select id from public.ingredients limit 1),'shop_on',current_date,
    'display_name','fixture','packs',1,'pack_size',1,'quantity_needed',1,'trip',0,'unit','kg',
    'unit_price_eur',1,'cost_eur',1,'regular_cost_eur',1,'risk','stable','is_promo',false,
    'category','other','price_source','kzp_open_data','sold_by_weight',false));
  begin
    perform public.commit_meal_swap_v2(u,m,request_id,fingerprint,token,additions,'{}',delta,rec-'old_recipe_name');
    raise exception 'Invalid audit accepted';
  exception when not_null_violation then null; end;
  if exists(select 1 from public.grocery_items where menu_id=m) or token<>public.meal_swap_token_v1(u,m)
    then raise exception 'Partial writes after failure'; end if;
  if public.meal_swap_applied_v2(u,m,request_id,fingerprint) then raise exception 'Failed swap receipted'; end if;
  if public.commit_meal_swap_v2(u,m,request_id,fingerprint,token,additions,'{}',delta,rec)<>2 then
    raise exception 'Wrong allowance'; end if;
  if not public.meal_swap_applied_v2(u,m,request_id,fingerprint) then raise exception 'Receipt missing'; end if;
  begin
    perform public.meal_swap_applied_v2(m,m,request_id,fingerprint);
    raise exception 'Non-owner read a receipt';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.commit_meal_swap_v2(u,m,request_id,repeat('b',64),token,additions,'{}',delta,rec);
    raise exception 'Changed request accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.commit_meal_swap_v1(u,m,token,additions,'{}',delta,rec);
    raise exception 'Replay accepted';
  exception when sqlstate 'PT409' then null; end;
  update public.grocery_items set checked=true where menu_id=m returning id into item;
  delta := jsonb_set(delta,'{plan,recipes,0,id}','"other"');
  begin
    perform public.commit_meal_swap_v1(u,m,public.meal_swap_token_v1(u,m),'[]',array[item],delta,rec);
    raise exception 'Checked item deleted';
  exception when sqlstate 'PT409' then null; end;
  insert into public.menu_swaps(menu_id,user_id,day,meal_index,reason,old_recipe_name,new_recipe_name)
    select m,u,0,0,'dislike_taste','a','b' from generate_series(1,2);
  begin
    perform public.commit_meal_swap_v1(u,m,public.meal_swap_token_v1(u,m),'[]','{}',delta,rec);
    raise exception 'Menu limit bypassed';
  exception when sqlstate 'PT402' then null; end;
  -- Lost reply. Recover despite consumed allowance, a stale token and a newer cart.
  if public.commit_meal_swap_v2(u,m,request_id,fingerprint,token,additions,'{}',delta,rec)<>-1
     or (select count(*) from public.menu_swaps where menu_id=m)<>3
     or (select count(*) from public.grocery_items where menu_id=m)<>1 then
    raise exception 'Duplicate charged or basket changed'; end if;
end $$;
rollback;

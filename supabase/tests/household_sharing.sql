-- Household sharing: run after the migrations (psql -v ON_ERROR_STOP=1 -f ...). Everything rolls back.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'member@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'stranger@example.com');
insert into public.profiles (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'member@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'stranger@example.com')
on conflict (id) do nothing;
insert into public.menus (id, user_id, start_date, days, budget_eur, household_portions, status)
values ('00000000-0000-0000-0000-00000000aaaa', '00000000-0000-0000-0000-0000000000a1', current_date, 7, 80, 2, 'ready');
-- The invited member already has a separate personal menu. Joining must not hide it.
insert into public.menus (id, user_id, start_date, days, budget_eur, household_portions, status)
values ('00000000-0000-0000-0000-00000000aaab', '00000000-0000-0000-0000-0000000000b2', current_date, 3, 30, 1, 'ready');
insert into public.grocery_items (id, menu_id, user_id, ingredient_id, display_name, shop_on, packs, quantity_needed, unit,
  unit_price_eur, cost_eur, regular_cost_eur, risk, category, price_source)
select '00000000-0000-0000-0000-00000000bbbb', '00000000-0000-0000-0000-00000000aaaa',
  '00000000-0000-0000-0000-0000000000a1', id, 'X', current_date, 1, 1, 'kg', 1, 1, 1, 'stable', 'other', 'kzp_open_data'
from public.ingredients limit 1;

-- Supabase's default privileges (row level security does the filtering); the auth stub does not grant them.
grant select on public.menus, public.grocery_items, public.profiles to authenticated;

set local role authenticated;

-- The owner invites.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
create temp table t_code on commit drop as select public.create_household_invite() as code;
do $$ begin
  if (select code from t_code) !~ '^[A-HJ-NP-Z2-9]{8}$' then raise exception 'bad code'; end if;
  begin perform public.join_household((select code from t_code)); raise exception 'joined own household';
  exception when others then if sqlerrm not like '%own household%' then raise; end if; end;
end $$;

-- A stranger sees nothing.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', true);
do $$ begin
  if (select count(*) from public.menus) <> 0 or (select count(*) from public.grocery_items) <> 0 then
    raise exception 'stranger sees the owner''s menu';
  end if;
  begin perform public.join_household('ABCDEFGH'); raise exception 'joined with a wrong code';
  exception when others then if sqlerrm not like '%invalid or expired%' then raise; end if; end;
end $$;

-- The member joins with the code (lower case, spaces) and can see and tick the owner's list.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
do $$ begin
  if public.join_household(' ' || lower((select code from t_code)) || ' ') <> '00000000-0000-0000-0000-0000000000a1' then
    raise exception 'wrong owner';
  end if;
  if (select count(*) from public.menus) <> 2 then raise exception 'member cannot see own AND shared menus'; end if;
  if (select count(*) from public.menus where user_id='00000000-0000-0000-0000-0000000000a1')<>1 then
    raise exception 'shared menu missing'; end if;
  if (select count(*) from public.menus where user_id='00000000-0000-0000-0000-0000000000b2')<>1 then
    raise exception 'personal menu hidden by household membership'; end if;
  update public.grocery_items set checked = true where id = '00000000-0000-0000-0000-00000000bbbb';
  if not found then raise exception 'member cannot tick'; end if;
  if (select count(*) from public.my_household()) <> 2 then raise exception 'household should list 2 people'; end if;
  begin perform public.create_household_invite(); raise exception 'member created an invite';
  exception when others then if sqlerrm not like '%members cannot invite%' then raise; end if; end;
end $$;

-- The code is single-use.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', true);
do $$ begin
  begin perform public.join_household((select code from t_code)); raise exception 'code reused';
  exception when others then if sqlerrm not like '%invalid or expired%' then raise; end if; end;
end $$;

-- The member leaves and loses access.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
do $$ begin
  if public.leave_household() <> 1 then raise exception 'leave removed nothing'; end if;
  if (select count(*) from public.menus) <> 1 then
    raise exception 'former member must retain own menu but not shared owner menu'; end if;
  if exists(select 1 from public.menus where user_id='00000000-0000-0000-0000-0000000000a1') then
    raise exception 'former member still sees owner menu'; end if;
end $$;

reset role;
select 'household sharing: ok';
rollback;

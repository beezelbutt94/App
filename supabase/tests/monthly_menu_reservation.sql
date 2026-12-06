-- Disposable PostgreSQL 17 CI only. Make no permanent changes to the database.
\set ON_ERROR_STOP on
begin;
\ir ../optional/monthly_menu_reservation.sql

insert into auth.users(id,email) values
  ('c759df34-0712-49b4-a392-b75c20b43f10','monthly@example.test'),
  ('c759df34-0712-49b4-a392-b75c20b43f11','allowance@example.test');
insert into public.profiles(id,email)
  select id,email from auth.users where email in ('monthly@example.test','allowance@example.test')
  on conflict(id) do nothing;

-- Match the standard Supabase grants omitted from the standalone CI bootstrap.
grant select, insert, update, delete on public.menus to service_role;
grant select, update on public.profiles to service_role;
grant select on public.household_members, public.app_admins to service_role;
grant execute on function public.has_active_subscription(uuid) to service_role;

set local role service_role;
do $$
declare
  u uuid := 'c759df34-0712-49b4-a392-b75c20b43f10';
  t uuid := 'c759df34-0712-49b4-a392-b75c20b43f11';
  nonce uuid := gen_random_uuid();
  draft jsonb := '{"start_date":"2040-01-01","days":3,"budget_eur":80,"store_ids":[],"household_portions":2,"locale":"bg"}';
  mid uuid;
  resp jsonb;
  client text;
begin
  foreach client in array array['anon', 'authenticated'] loop
    if has_function_privilege(client,'public.reserve_monthly_menu(uuid,uuid,boolean,boolean,jsonb)','execute')
       or has_function_privilege(client,'public.sync_menu_reservation()','execute')
       or has_table_privilege(client,'public.menu_reservations','select,insert,update,delete,truncate') then
      raise exception 'client can bypass quota';
    end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid='public.menu_reservations'::regclass) then
    raise exception 'missing RLS';
  end if;
  if public.reserve_monthly_menu(u,nonce,false,false,draft || '{"days":4}')->>'error'
       is distinct from 'allowance_changed' then raise exception 'ordinary days'; end if;
  -- The lifetime counter must not suppress the next month's benefit.
  update public.profiles set free_plans_used = 1 where id=u;
  resp := public.reserve_monthly_menu(u,nonce,false,false,draft);
  mid := (resp->>'id')::uuid;
  if mid is null or resp->>'created' is distinct from 'true' then raise exception 'base reservation'; end if;
  if (select month from public.menu_reservations where menu_id=mid) is distinct from
      date_trunc('month',clock_timestamp() at time zone 'Europe/Sofia')::date then raise exception 'spoofed month'; end if;
  if public.reserve_monthly_menu(u,nonce,false,false,draft)
       is distinct from jsonb_build_object('id',mid,'created',false) then raise exception 'duplicate request'; end if;
  if public.reserve_monthly_menu(u,gen_random_uuid(),false,true,draft)->>'error'
       is distinct from 'already_generating' then raise exception 'overlapping requests'; end if;
  update public.menus set created_at=now()-interval '15 minutes' where id=mid;
  resp := public.reserve_monthly_menu(u,gen_random_uuid(),false,false,draft);
  if not (select released from public.menu_reservations where menu_id=mid) or resp->>'created' is distinct from 'true'
    then raise exception 'stale worker recovery'; end if;
  begin
    update public.menus set status='ready' where id=mid;
    raise exception 'late worker succeeded';
  exception when raise_exception then
    if sqlerrm <> 'invalid transition for reserved menu' then raise; end if;
  end;
  mid := (resp->>'id')::uuid;
  update public.menus set status='ready' where id=mid;
  delete from public.menus where id=mid;
  if public.reserve_monthly_menu(u,gen_random_uuid(),false,false,draft)->>'error'
       is distinct from 'share_reward_available' then raise exception 'deleted menu restored allowance'; end if;
  resp := public.reserve_monthly_menu(u,gen_random_uuid(),false,true,draft);
  if resp->>'created' is distinct from 'true' then raise exception 'share denied'; end if;
  update public.menus set status='failed' where id=(resp->>'id')::uuid;
  resp := public.reserve_monthly_menu(u,gen_random_uuid(),false,true,draft);
  if resp->>'created' is distinct from 'true' then raise exception 'failed share consumed slot'; end if;
  update public.menus set status='ready' where id=(resp->>'id')::uuid;
  if public.reserve_monthly_menu(u,gen_random_uuid(),false,true,draft)->>'error'
       is distinct from 'allowance_exhausted' then raise exception 'duplicate share'; end if;
  if public.reserve_monthly_menu(t,nonce,true,false,draft || '{"days":8}')->>'error'
       is distinct from 'allowance_changed' then raise exception 'tester days'; end if;
  for i in 1..4 loop
    resp := public.reserve_monthly_menu(t,gen_random_uuid(),true,false,draft || '{"days":7}');
    if resp->>'created' is distinct from 'true' then raise exception 'tester denied'; end if;
    update public.menus set status='ready' where id=(resp->>'id')::uuid;
  end loop;
  if public.reserve_monthly_menu(t,nonce,true,true,draft)->>'error'
       is distinct from 'allowance_exhausted' then raise exception 'tester extra share'; end if;
end $$;
reset role;
-- Simulate rollover without exposing a caller-supplied time in the RPC.
update public.menu_reservations set month=month-interval '1 month';
do $$
declare u uuid;
begin
  for u in select distinct user_id from public.menu_reservations loop
    if public.reserve_monthly_menu(u,gen_random_uuid(),u='c759df34-0712-49b4-a392-b75c20b43f11'::uuid,false,
      '{"start_date":"2027-01-01","days":3,"budget_eur":80,"store_ids":[],"household_portions":2,"locale":"bg"}')->>'created'
        is distinct from 'true' then raise exception 'no rollover'; end if;
  end loop;
end $$;
rollback;
select 'monthly menu reservation: ok';

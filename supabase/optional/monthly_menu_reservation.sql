-- Review and install in one transaction on an isolated instance before enabling the API flag.
-- Additive on both current production and the older monthly_share_claims QA schema.
create table public.menu_reservations (
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  menu_id uuid unique references public.menus(id) on delete set null,
  month date not null,
  kind text not null check (kind in ('base', 'share', 'tester', 'premium')),
  slot int check (slot between 1 and 4),
  released boolean not null default false,
  primary key (user_id, request_id),
  check ((kind = 'premium') = (slot is null))
);
create unique index menu_reservation_month_slot on public.menu_reservations (user_id, month, slot)
  where not released and slot is not null;
alter table public.menu_reservations enable row level security;
revoke all on public.menu_reservations from public, anon, authenticated, service_role;
grant select, insert on public.menu_reservations to service_role;
grant update (released) on public.menu_reservations to service_role;

create function public.sync_menu_reservation() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare k text;
begin
  select kind into k from public.menu_reservations where menu_id = new.id;
  if not found then return new; end if;
  if old.status = 'generating' and new.status = 'failed' then
    update public.menu_reservations set released = true where menu_id = new.id;
  elsif old.status = 'generating' and new.status = 'ready' then
    -- Preserve the old first-free counter for compatibility on rollback.
    if k <> 'premium' then
      update public.profiles set free_plans_used = greatest(1, free_plans_used) where id = new.user_id;
    end if;
  elsif old.status not in ('archived','ready') or new.status not in ('archived','ready') then
    raise exception 'invalid transition for reserved menu';
  end if;
  return new;
end $$;
revoke all on function public.sync_menu_reservation() from public, anon, authenticated;
grant execute on function public.sync_menu_reservation() to service_role;
create trigger sync_menu_reservation after update of status on public.menus
  for each row when (old.status is distinct from new.status)
  execute function public.sync_menu_reservation();

-- Only the session-verifying API can invoke this. p_tester comes from server config.
create function public.reserve_monthly_menu(
  p_user uuid, p_request uuid, p_tester boolean, p_shared boolean, p_menu jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  m public.menus;
  previous public.menu_reservations;
  stamp timestamptz;
  period date;
  k text;
  used int;
  reserved_slot int;
begin
  if p_user is null or p_request is null then raise exception 'missing request identity'; end if;
  -- Serialize one person's requests across premium changes and Sofia month rollover.
  perform pg_advisory_xact_lock(hashtextextended('menu:' || p_user::text, 0));
  stamp := clock_timestamp();
  period := date_trunc('month', stamp at time zone 'Europe/Sofia')::date;
  if exists (select from public.household_members where member_id = p_user) then
    return jsonb_build_object('error', 'household_member');
  end if;
  -- The Vercel worker's hard limit is 300 seconds. Failed reservations retain their nonce.
  update public.menus set status = 'failed', error = '{"code":"internal","message":"Generation timed out"}'
    where user_id = p_user and status = 'generating' and created_at < stamp - interval '10 minutes'
    and exists (select from public.menu_reservations r where r.menu_id = menus.id);
  select * into previous from public.menu_reservations
    where user_id = p_user and request_id = p_request;
  if found then
    if previous.menu_id is null then return jsonb_build_object('error','request_expired'); end if;
    return jsonb_build_object('id',previous.menu_id,'created',false);
  end if;
  if exists (select from public.menus where user_id = p_user and status = 'generating'
      and created_at >= stamp - interval '10 minutes') then
    return jsonb_build_object('error','already_generating');
  end if;
  if not exists (select from public.app_admins where user_id = p_user) and
      (select count(*) from public.menus where user_id = p_user and created_at >= stamp - interval '24 hours') >= 10 then
    return jsonb_build_object('error','rate_limited');
  end if;

  m := jsonb_populate_record(null::public.menus, p_menu);
  if public.has_active_subscription(p_user) then
    k := 'premium';
  else
    select count(*) into used from public.menu_reservations
      where user_id = p_user and month = period and slot is not null and not released;
    if p_tester is true then
      if m.days > 7 then return jsonb_build_object('error','allowance_changed'); end if;
      if used >= 4 then return jsonb_build_object('error','allowance_exhausted'); end if;
      k := 'tester';
    else
      if m.days > 3 then return jsonb_build_object('error','allowance_changed'); end if;
      if used = 0 then k := 'base';
      elsif used >= 2 then return jsonb_build_object('error','allowance_exhausted');
      elsif p_shared is not true then return jsonb_build_object('error','share_reward_available');
      else k := 'share';
      end if;
    end if;
    reserved_slot := used + 1;
  end if;

  insert into public.menus(user_id, start_date, days, budget_eur, store_ids, household_portions, locale, created_at)
    values (p_user, m.start_date, m.days, m.budget_eur, m.store_ids, m.household_portions, m.locale, stamp)
    returning id into m.id;
  insert into public.menu_reservations (user_id, request_id, menu_id, month, kind, slot)
    values (p_user, p_request, m.id, period, k, reserved_slot);
  return jsonb_build_object('id',m.id,'created',true);
end $$;
revoke all on function public.reserve_monthly_menu(uuid,uuid,boolean,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.reserve_monthly_menu(uuid,uuid,boolean,boolean,jsonb) to service_role;

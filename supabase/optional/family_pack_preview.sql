-- Fresh, isolated database only. QA already has these three schema revisions.
-- 20261116110000_family_pack_interest.sql
create table public.family_pack_pilot_state (
  singleton boolean primary key default true check (singleton),
  accepting_interest boolean not null default false
);
insert into public.family_pack_pilot_state default values;
alter table public.family_pack_pilot_state enable row level security;
revoke all on public.family_pack_pilot_state from public, anon, authenticated;
grant select (singleton, accepting_interest) on public.family_pack_pilot_state to authenticated;
create policy family_pack_pilot_state_read on public.family_pack_pilot_state
  for select to authenticated using (true);

create table public.family_pack_interest (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  contact_requested boolean not null check (contact_requested is true),
  campaign text not null default 'family_pack_varna_v1',
  offer_eur numeric(5,2) not null default 9.90,
  consent_version text not null default 'family_pack_one_notice_v1'
);

alter table public.family_pack_interest enable row level security;
revoke all on public.family_pack_interest from public, anon, authenticated;
grant insert (user_id, contact_requested) on public.family_pack_interest to authenticated;
create policy family_pack_interest_insert_own on public.family_pack_interest
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and coalesce((select auth.jwt())->>'is_anonymous', 'false') = 'false'
    and exists (
      select 1 from public.family_pack_pilot_state
      where singleton and accepting_interest
    )
  );

-- 20261116184500_family_pack_operator.sql
alter table public.user_roles drop constraint user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('tester', 'moderator', 'family_pack'));
alter table public.family_pack_interest add column withdrawn_at timestamptz;

create function public.can_operate_family_pack() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u join auth.sessions s on s.user_id = u.id
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
      and s.id::text = ((select auth.jwt())->>'session_id')
      and (s.not_after is null or s.not_after > now())
      and not public.is_blocked(u.id)
      and (public.is_founder_user(u.id) or public.has_role(u.id, 'family_pack'))
  );
$$;
revoke all on function public.can_operate_family_pack() from public, anon, authenticated;
grant execute on function public.can_operate_family_pack() to authenticated;

create function public.family_pack_operator_requests() returns table (
  user_id uuid, created_at timestamptz, withdrawn_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.can_operate_family_pack() then
    raise insufficient_privilege using message = 'Family pack operator access required';
  end if;
  return query
    select i.user_id, i.created_at, i.withdrawn_at from public.family_pack_interest i
    order by i.created_at desc, i.user_id limit 100;
end;
$$;
revoke all on function public.family_pack_operator_requests() from public, anon, authenticated;
grant execute on function public.family_pack_operator_requests() to authenticated;

create function public.family_pack_mark_withdrawn(target uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_operate_family_pack() then
    raise insufficient_privilege using message = 'Family pack operator access required';
  end if;
  update public.family_pack_interest set withdrawn_at = now()
    where user_id = target and withdrawn_at is null;
  if not found then return false; end if;
  insert into public.admin_audit (actor_id, action, target_user_id)
    values ((select auth.uid()), 'pack.mark_withdrawn', target);
  return true;
end;
$$;
revoke all on function public.family_pack_mark_withdrawn(uuid) from public, anon, authenticated;
grant execute on function public.family_pack_mark_withdrawn(uuid) to authenticated;

-- 20261124100000_family_pack_verified_sessions.sql
-- Forward hardening for databases that already applied the original interest migration.
-- The public route is not a security boundary for direct Data API inserts.
create or replace function public.family_pack_can_submit() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u join auth.sessions s on s.user_id = u.id
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
      and s.id::text = ((select auth.jwt())->>'session_id')
      and (s.not_after is null or s.not_after > now())
      and not public.is_blocked(u.id)
  );
$$;
revoke all on function public.family_pack_can_submit() from public, anon, authenticated;
grant execute on function public.family_pack_can_submit() to authenticated;

drop policy if exists family_pack_interest_insert_own on public.family_pack_interest;
create policy family_pack_interest_insert_own on public.family_pack_interest
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (select public.family_pack_can_submit())
    and coalesce((select auth.jwt())->>'is_anonymous', 'false') = 'false'
    and exists (
      select 1 from public.family_pack_pilot_state
      where singleton and accepting_interest
    )
  );

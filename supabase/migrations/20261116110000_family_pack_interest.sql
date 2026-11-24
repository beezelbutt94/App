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
-- The public route is not a security boundary for direct Data API inserts.
create function public.family_pack_can_submit() returns boolean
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

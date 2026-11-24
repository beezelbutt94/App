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

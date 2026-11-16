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
  );

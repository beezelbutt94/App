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

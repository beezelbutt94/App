-- Household sharing: the person who plans (the owner) invites others with a short code. Members see the owner's
-- menus and shopping list and tick items off; every tick reaches the other phones through Supabase Realtime.
-- Policies here are added next to the "own" ones (permissive policies are OR-ed), so no existing policy changes.

create table public.household_members (
  member_id uuid primary key references public.profiles (id) on delete cascade, -- one household per member
  owner_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  check (member_id <> owner_id)
);
create index household_members_owner_idx on public.household_members (owner_id);

create table public.household_invites (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),  -- no 0/O/1/I: easy to read out loud
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  used_by uuid references public.profiles (id) on delete set null,
  used_at timestamptz
);
create index household_invites_owner_idx on public.household_invites (owner_id, created_at desc);

alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
revoke all on public.household_members, public.household_invites from anon, authenticated;
grant select on public.household_members, public.household_invites to authenticated;

-- Owner and members see the household; owners see their own invites. Changes go through the functions below.
create policy household_members_select on public.household_members
  for select to authenticated
  using (member_id = (select auth.uid()) or owner_id = (select auth.uid()));
create policy household_invites_select_own on public.household_invites
  for select to authenticated using (owner_id = (select auth.uid()));

-- Whether the signed-in user may see this owner's menus: it is them, or they joined the owner's household.
-- security definer: a policy on menus must not depend on household_members' own policies.
create or replace function public.in_household_of(p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_owner = (select auth.uid())
      or exists (select 1 from public.household_members m
                 where m.owner_id = p_owner and m.member_id = (select auth.uid()));
$$;
revoke execute on function public.in_household_of(uuid) from public, anon;
grant execute on function public.in_household_of(uuid) to authenticated;

create policy menus_select_household on public.menus
  for select to authenticated using (public.in_household_of(user_id));
create policy grocery_items_select_household on public.grocery_items
  for select to authenticated using (public.in_household_of(user_id));
-- Members may tick items too (the column grant still limits updates to "checked").
create policy grocery_items_check_household on public.grocery_items
  for update to authenticated
  using (public.in_household_of(user_id)) with check (public.in_household_of(user_id));

-- A new 8-character code, valid 48 hours. At most 5 unused codes per owner per day.
create or replace function public.create_household_invite() returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  new_code text;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_members where member_id = me) then
    raise exception 'members cannot invite; the household owner does' using errcode = 'P0001', hint = 'member_cannot_invite';
  end if;
  if (select count(*) from public.household_invites
      where owner_id = me and used_by is null and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too many open invites' using errcode = 'P0001', hint = 'too_many_invites';
  end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into new_code from generate_series(1, 8);
    begin
      insert into public.household_invites (code, owner_id) values (new_code, me);
      return new_code;
    exception when unique_violation then
      -- 32^8 codes: a clash is rare; draw again
    end;
  end loop;
end;
$$;

-- Join with a code. Returns the owner's id. A member of another household leaves it first.
create or replace function public.join_household(p_code text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  inv public.household_invites;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  select * into inv from public.household_invites
   where code = upper(btrim(p_code)) for update;
  if not found or inv.used_by is not null or inv.expires_at < now() then
    raise exception 'invalid or expired code' using errcode = 'P0001', hint = 'invalid_code';
  end if;
  if inv.owner_id = me then
    raise exception 'that is your own household' using errcode = 'P0001', hint = 'own_household';
  end if;
  if exists (select 1 from public.household_members where owner_id = me) then
    raise exception 'others have joined your household; remove them first' using errcode = 'P0001', hint = 'has_members';
  end if;
  insert into public.household_members (member_id, owner_id) values (me, inv.owner_id)
  on conflict (member_id) do update set owner_id = excluded.owner_id, joined_at = now();
  update public.household_invites set used_by = me, used_at = now() where code = inv.code;
  return inv.owner_id;
end;
$$;

-- A member leaves; an owner removes a member (p_member) or everyone (null).
create or replace function public.leave_household(p_member uuid default null) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  removed int;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  delete from public.household_members
   where member_id = me
      or (owner_id = me and (p_member is null or member_id = p_member));
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- Owner and members of the signed-in user's household, with display names (for the Profile screen).
create or replace function public.my_household()
returns table (user_id uuid, display_name text, email text, is_owner boolean, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  with h as (
    select coalesce((select owner_id from public.household_members where member_id = (select auth.uid())),
                    (select auth.uid())) as owner_id
  )
  select p.id, p.display_name, p.email, true, null::timestamptz
    from h join public.profiles p on p.id = h.owner_id
   where exists (select 1 from public.household_members m where m.owner_id = h.owner_id)
  union all
  select p.id, p.display_name, p.email, false, m.joined_at
    from h join public.household_members m on m.owner_id = h.owner_id
    join public.profiles p on p.id = m.member_id;
$$;

revoke execute on function public.create_household_invite(), public.join_household(text),
  public.leave_household(uuid), public.my_household() from public, anon;
grant execute on function public.create_household_invite(), public.join_household(text),
  public.leave_household(uuid), public.my_household() to authenticated;

-- Live shopping list: ticks reach every phone in the household (Realtime applies the RLS above).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'grocery_items') then
    alter publication supabase_realtime add table public.grocery_items;
  end if;
end $$;

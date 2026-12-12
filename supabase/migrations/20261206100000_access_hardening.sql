-- Access hardening from the launch audit. Additive: new functions and policies, and functions or policies recreated
-- with the same names and stricter bodies. No table, column or row is removed.
--   1. A blocked account loses its roles and can no longer write community, staff-facing or profile data, even
--      with an access token issued before the block (it stays valid for up to an hour).
--   2. Menus and shopping lists are read through an index instead of a per-row function call.
--   3. (Published recipes: see 20261206101000_recipes_published_read.sql, a file of its own because the recipe
--      catalog is installed out of order and that fix has to be applied again after it.)
--   4. The forum rate limit no longer tells one user about another user's activity.
--   5. An invite cannot make someone the owner of a household while they are a member of another one.

-- ---------------------------------------------------------------------------------------------------- 1. blocks
-- Whether the signed-in user is blocked. Only reveals the caller's own status (is_blocked stays service-role only).
create or replace function public.am_i_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks b where b.user_id = (select auth.uid()));
$$;
revoke execute on function public.am_i_blocked() from public, anon;
grant execute on function public.am_i_blocked() to authenticated, service_role;

-- Founder-granted roles (moderator, tester...) stop applying the moment an account is blocked.
create or replace function public.has_role(uid uuid, wanted text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = uid and r.role = wanted and (r.expires_at is null or r.expires_at > now()))
  and not exists (select 1 from public.user_blocks b where b.user_id = uid);
$$;
revoke execute on function public.has_role(uuid, text) from public, anon, authenticated;

-- Restrictive policies are AND-ed with the existing permissive ones: nothing a user could do before is widened, and a
-- blocked account cannot write here at all. Left out on purpose: consents (withdrawing consent is always allowed),
-- support_tickets (the way to contest a block) and the household's own planning data.
do $blocks$
declare t text;
begin
  foreach t in array array['forum_posts', 'forum_replies', 'forum_reports', 'store_requests', 'media_library',
                           'personal_recipe_drafts', 'profiles'] loop
    execute format('create policy %I on public.%I as restrictive for insert to authenticated '
                   'with check (not (select public.am_i_blocked()))', t || '_not_blocked_insert', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated '
                   'using (not (select public.am_i_blocked())) with check (not (select public.am_i_blocked()))',
                   t || '_not_blocked_update', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated '
                   'using (not (select public.am_i_blocked()))', t || '_not_blocked_delete', t);
  end loop;
end $blocks$;
-- Abuse reports name their reporters: a blocked moderator must not keep reading them.
create policy forum_reports_not_blocked_select on public.forum_reports as restrictive for select to authenticated
  using (not (select public.am_i_blocked()));

-- ----------------------------------------------------------------------------------------- 2. household reads
-- The owners whose menus the signed-in user may read: themselves, and the household they joined (at most one).
-- Evaluated once per query (an initplan), so "user_id = any(...)" uses menus_user_idx instead of scanning every menu.
create or replace function public.my_household_owner_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array[(select auth.uid())]
      || coalesce(array(select m.owner_id from public.household_members m where m.member_id = (select auth.uid())),
                  '{}'::uuid[]);
$$;
revoke execute on function public.my_household_owner_ids() from public, anon;
grant execute on function public.my_household_owner_ids() to authenticated, service_role;

drop policy if exists menus_select_household on public.menus;
create policy menus_select_household on public.menus
  for select to authenticated using (user_id = any ((select public.my_household_owner_ids())::uuid[]));
drop policy if exists grocery_items_select_household on public.grocery_items;
create policy grocery_items_select_household on public.grocery_items
  for select to authenticated using (user_id = any ((select public.my_household_owner_ids())::uuid[]));
drop policy if exists grocery_items_check_household on public.grocery_items;
create policy grocery_items_check_household on public.grocery_items
  for update to authenticated
  using (user_id = any ((select public.my_household_owner_ids())::uuid[]))
  with check (user_id = any ((select public.my_household_owner_ids())::uuid[]));

-- ------------------------------------------------------------------------------------------- 4. forum rate limit
-- The trigger runs before row level security. A signed-in user writing a row for someone else is refused first, so
-- the "rate limited" answer can no longer reveal how much that person posted or reported in the last hour.
create or replace function public.community_submission_limit() returns trigger
language plpgsql security definer set search_path='' as $$
declare who uuid; frequency int; cap int;
begin
  -- Read only fields present in the triggering table's row type.
  if TG_TABLE_NAME='forum_reports' then
    who := new.reporter_id;
  else
    who := new.author_id;
  end if;
  if (select auth.uid()) is not null and who is distinct from (select auth.uid()) then
    raise exception 'community_submission_owner_forbidden' using errcode = '42501';
  end if;
  -- Do not allow clients to predate submissions and bypass the hourly cap.
  new.created_at := now();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(TG_TABLE_NAME),pg_catalog.hashtext(who::text));
  if TG_TABLE_NAME='forum_posts' then
    select count(*) into frequency from public.forum_posts
      where author_id=who and created_at>now()-interval '1 hour';
    cap:=5;
  elsif TG_TABLE_NAME='forum_replies' then
    select count(*) into frequency from public.forum_replies
      where author_id=who and created_at>now()-interval '1 hour';
    cap:=20;
  elsif TG_TABLE_NAME='forum_reports' then
    select count(*) into frequency from public.forum_reports
      where reporter_id=who and created_at>now()-interval '1 hour';
    cap:=10;
  else
    raise exception 'Unsupported community resource';
  end if;
  if frequency>=cap then
    raise exception 'Community request rate limited' using errcode='P0001', hint='rate_limited';
  end if;
  return new;
end $$;
revoke all on function public.community_submission_limit() from public,anon,authenticated;

-- ------------------------------------------------------------------------------------------- 5. household invites
-- Join with a code. Returns the owner's id. A member of another household leaves it first. The inviter must still be
-- an owner (a code made before they joined someone else is dead), and joining retires the joiner's own open codes.
create or replace function public.join_household(p_code text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  inv public.household_invites;
  code_owner uuid;
  person_lock int;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;
  -- Joins that involve the same person run one after another. Without this, A could join C while B is still joining
  -- A: each check below would read the other join as not having happened, and A would end up a member who owns a
  -- household. The joiner and the inviter are locked in one fixed order (by key), so two joins cannot deadlock.
  select owner_id into code_owner from public.household_invites where code = upper(btrim(p_code));
  for person_lock in
    select distinct pg_catalog.hashtext(p::text) from unnest(array[me, code_owner]) p where p is not null order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('household_join'), person_lock);
  end loop;
  select * into inv from public.household_invites
   where code = upper(btrim(p_code)) for update;
  if not found or inv.used_by is not null or inv.expires_at < now() then
    raise exception 'invalid or expired code' using errcode = 'P0001', hint = 'invalid_code';
  end if;
  if inv.owner_id = me then
    raise exception 'that is your own household' using errcode = 'P0001', hint = 'own_household';
  end if;
  if exists (select 1 from public.household_members where member_id = inv.owner_id) then
    raise exception 'invalid or expired code' using errcode = 'P0001', hint = 'invalid_code';
  end if;
  if exists (select 1 from public.household_members where owner_id = me) then
    raise exception 'others have joined your household; remove them first' using errcode = 'P0001', hint = 'has_members';
  end if;
  insert into public.household_members (member_id, owner_id) values (me, inv.owner_id)
  on conflict (member_id) do update set owner_id = excluded.owner_id, joined_at = now();
  update public.household_invites set used_by = me, used_at = now() where code = inv.code;
  delete from public.household_invites where owner_id = me and used_by is null;
  return inv.owner_id;
end;
$$;

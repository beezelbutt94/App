\set ON_ERROR_STOP on
-- Access hardening (20261206100000 and 20261206101000): blocks, household reads, published recipes, forum rate limit,
-- invites.
-- Run after the migrations on a disposable database; everything rolls back.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000a501', 'mod@example.invalid'),
  ('00000000-0000-4000-8000-00000000a502', 'author@example.invalid'),
  ('00000000-0000-4000-8000-00000000a503', 'owner-a@example.invalid'),
  ('00000000-0000-4000-8000-00000000a504', 'member-b@example.invalid'),
  ('00000000-0000-4000-8000-00000000a505', 'owner-c@example.invalid');
insert into public.profiles (id, email) values
  ('00000000-0000-4000-8000-00000000a501', 'mod@example.invalid'),
  ('00000000-0000-4000-8000-00000000a502', 'author@example.invalid'),
  ('00000000-0000-4000-8000-00000000a503', 'owner-a@example.invalid'),
  ('00000000-0000-4000-8000-00000000a504', 'member-b@example.invalid'),
  ('00000000-0000-4000-8000-00000000a505', 'owner-c@example.invalid')
on conflict (id) do nothing;
insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000a501', 'moderator');
insert into public.forum_posts (id, author_id, title, body, status) values
  ('00000000-0000-4000-8000-00000000f501', '00000000-0000-4000-8000-00000000a502', 'Супа от боб', 'Рецепта за супа', 'published');
-- Supabase's default privileges (row level security does the filtering); the auth stub does not grant them.
grant select on public.menus, public.grocery_items, public.profiles, public.forum_posts, public.forum_reports to authenticated;
grant update (status, reviewed_at) on public.forum_posts to authenticated;
-- An app administrator (moderates like a moderator, but through app_admins, which a block does not remove) and one
-- open abuse report: both exist to show what only the restrictive policies stop.
insert into public.app_admins (user_id, staff_marker) values ('00000000-0000-4000-8000-00000000a504', 'KYM-TEST-A504');
insert into public.forum_reports (reporter_id, post_id, reason)
  values ('00000000-0000-4000-8000-00000000a502', '00000000-0000-4000-8000-00000000f501', 'Реклама и спам в поста');

-- Every table a blocked account must not write has all three restrictive policies (and reports the read one).
do $$
declare t text; missing text;
begin
  foreach t in array array['forum_posts', 'forum_replies', 'forum_reports', 'store_requests', 'media_library',
                           'personal_recipe_drafts', 'profiles'] loop
    select string_agg(wanted, ', ') into missing
      from unnest(array[t || '_not_blocked_insert', t || '_not_blocked_update', t || '_not_blocked_delete']) wanted
     where not exists (select 1 from pg_policy p where p.polrelid = ('public.' || t)::regclass and p.polname = wanted
                          and not p.polpermissive);
    if missing is not null then raise exception 'restrictive block policies missing on %: %', t, missing; end if;
  end loop;
  if not exists (select 1 from pg_policy p where p.polrelid = 'public.forum_reports'::regclass
                    and p.polname = 'forum_reports_not_blocked_select' and not p.polpermissive and p.polcmd = 'r') then
    raise exception 'blocked moderators can still read abuse reports: the restrictive read policy is missing';
  end if;
end $$;

-- ------------------------------------------------------------------------------------- a blocked moderator
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a501', true);
do $$ begin
  if not public.am_i_moderator() then raise exception 'moderator role not effective before the block'; end if;
  update public.forum_posts set status = 'hidden' where id = '00000000-0000-4000-8000-00000000f501';
  if not found then raise exception 'an active moderator could not moderate'; end if;
  update public.forum_posts set status = 'published' where id = '00000000-0000-4000-8000-00000000f501';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);
insert into public.user_blocks (user_id, reason) values ('00000000-0000-4000-8000-00000000a501', 'ci');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a501', true);
do $$
declare refused boolean := false;
begin
  if public.am_i_moderator() then raise exception 'a blocked account kept the moderator role'; end if;
  if not public.am_i_blocked() then raise exception 'am_i_blocked does not see the block'; end if;
  update public.forum_posts set status = 'hidden' where id = '00000000-0000-4000-8000-00000000f501';
  if found then raise exception 'a blocked moderator still moderated a post'; end if;
  begin
    insert into public.forum_posts (author_id, title, body)
      values ('00000000-0000-4000-8000-00000000a501', 'Спам спам', 'Спам спам спам');
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'a blocked account could still post'; end if;
end $$;

-- What the role check does not cover, only the restrictive policies: a blocked app administrator, a blocked
-- account's own profile, and a blocked reader of abuse reports.
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a504', true);
do $$ begin
  if (select count(*) from public.forum_reports) = 0 then raise exception 'an active administrator cannot read abuse reports'; end if;
  update public.forum_posts set status = 'hidden' where id = '00000000-0000-4000-8000-00000000f501';
  if not found then raise exception 'an active administrator could not moderate'; end if;
  update public.forum_posts set status = 'published' where id = '00000000-0000-4000-8000-00000000f501';
  update public.profiles set display_name = 'Преди' where id = '00000000-0000-4000-8000-00000000a504';
  if not found then raise exception 'an active account could not edit its own profile'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);
insert into public.user_blocks (user_id, reason) values ('00000000-0000-4000-8000-00000000a504', 'ci');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a504', true);
do $$ begin
  update public.forum_posts set status = 'hidden' where id = '00000000-0000-4000-8000-00000000f501';
  if found then raise exception 'a blocked administrator still moderated a post'; end if;
  update public.profiles set display_name = 'След' where id = '00000000-0000-4000-8000-00000000a504';
  if found then raise exception 'a blocked account still edited its profile'; end if;
  if (select count(*) from public.forum_reports) <> 0 then raise exception 'a blocked administrator still reads abuse reports'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);
delete from public.user_blocks where user_id = '00000000-0000-4000-8000-00000000a504';
delete from public.app_admins where user_id = '00000000-0000-4000-8000-00000000a504';
set local role authenticated;

-- An account that is not blocked keeps posting, and cannot see whether someone else is blocked.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a502', true);
do $$ begin
  if public.am_i_blocked() then raise exception 'an unblocked account reads as blocked'; end if;
  insert into public.forum_posts (author_id, title, body)
    values ('00000000-0000-4000-8000-00000000a502', 'Въпрос', 'Как се прави боб?');
end $$;

-- ------------------------------------------------------------------------------------- forum rate-limit oracle
-- The victim is at the hourly cap; a stranger posting "as" the victim learns nothing from the error.
reset role;
select set_config('request.jwt.claim.sub', '', true);
insert into public.forum_posts (author_id, title, body)
  select '00000000-0000-4000-8000-00000000a505', 'Пост ' || g, 'Текст на поста' from generate_series(1, 5) g;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a502', true);
do $$
declare state text;
begin
  begin
    insert into public.forum_posts (author_id, title, body)
      values ('00000000-0000-4000-8000-00000000a505', 'Чужд пост', 'Чужд текст тук');
  exception when others then state := sqlstate;
  end;
  if state is distinct from '42501' then
    raise exception 'posting as another user answered % (must be 42501, never the rate limit)', state;
  end if;
end $$;

-- ------------------------------------------------------------------------------------- household reads use an index
reset role;
select set_config('request.jwt.claim.sub', '', true);
insert into public.menus (id, user_id, start_date, days, budget_eur, household_portions, status)
select gen_random_uuid(), '00000000-0000-4000-8000-00000000a505', current_date, 7, 80, 2, 'ready'
from generate_series(1, 200);
analyze public.menus;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a503', true);
set local enable_seqscan = off;
do $$
declare line text; plan text := '';
begin
  for line in execute 'explain select id, status from public.menus order by created_at desc limit 12' loop
    plan := plan || line || E'\n';
  end loop;
  if plan like '%Seq Scan on menus%' or plan like '%in_household_of%' then
    raise exception 'menus are still read with a full scan and a per-row check: %', plan;
  end if;
end $$;
reset enable_seqscan;
-- The shopping list is read and ticked off under the same once-per-query rule (no per-row function call).
reset role;
do $$
declare bad text;
begin
  select string_agg(policyname, ', ') into bad from pg_policies
   where schemaname = 'public'
     and policyname in ('menus_select_household', 'grocery_items_select_household', 'grocery_items_check_household')
     and (qual not like '%my_household_owner_ids%' or qual like '%in_household_of%'
          or (cmd = 'UPDATE' and with_check not like '%my_household_owner_ids%'));
  if bad is not null then raise exception 'household policies still call a function per row: %', bad; end if;
  if (select count(*) from pg_policies where schemaname = 'public' and policyname in
        ('menus_select_household', 'grocery_items_select_household', 'grocery_items_check_household')) <> 3 then
    raise exception 'a household read policy is missing';
  end if;
end $$;
set local role authenticated;

-- ------------------------------------------------------------------------------------- household invites
-- A (owner) makes a code, then joins C. The code dies with A's ownership, and A's open codes are retired.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a503', true);
create temp table t_codes (who text, code text) on commit drop;
insert into t_codes values ('a', public.create_household_invite());
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a505', true);
insert into t_codes values ('c', public.create_household_invite());
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a503', true);
select public.join_household((select code from t_codes where who = 'c'));
do $$ begin
  if exists (select 1 from public.household_invites where used_by is null) then
    raise exception 'joining a household left the joiner''s own open codes usable';
  end if;
end $$;
-- An invite that exists from before (older data): redeeming it must not create a member of a member.
reset role;
select set_config('request.jwt.claim.sub', '', true);
insert into public.household_invites (code, owner_id) values ('ABCDEFGH', '00000000-0000-4000-8000-00000000a503');
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a504', true);
do $$
declare hint text;
begin
  begin
    perform public.join_household('ABCDEFGH');
  exception when others then get stacked diagnostics hint = pg_exception_hint;
  end;
  if hint is distinct from 'invalid_code' then raise exception 'a member''s old invite was redeemed (hint %)', hint; end if;
end $$;
-- A still reads C's menus (as a member) and its own, never anyone else's.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a503', true);
do $$ begin
  if (select count(*) from public.menus where user_id = '00000000-0000-4000-8000-00000000a505') <> 200 then
    raise exception 'a member cannot read the owner''s menus';
  end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a504', true);
do $$ begin
  if (select count(*) from public.menus) <> 0 then raise exception 'a stranger reads someone''s menus'; end if;
end $$;

-- ------------------------------------------------------------------------------------- published recipes
reset role;
select set_config('request.jwt.claim.sub', '', true);
do $recipes$
begin
  if to_regclass('public.recipes') is null then return; end if;
  execute 'grant select on public.recipes to authenticated';
  alter table public.recipe_versions disable trigger user;
  insert into public.recipes (id, slug) values ('00000000-0000-4000-8000-00000000c501', 'ci-access-soup');
  insert into public.recipe_versions (id, recipe_id, version_no, title_bg, title_en, meal_types, servings, prep_minutes,
    published_at)
  values ('00000000-0000-4000-8000-00000000c502', '00000000-0000-4000-8000-00000000c501', 1, 'Супа', 'Soup',
    array['lunch']::text[], 2, 20, now());
  alter table public.recipe_versions enable trigger user;
end $recipes$;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000a502', true);
do $$ begin
  if to_regclass('public.recipes') is not null
     and not exists (select 1 from public.recipes where id = '00000000-0000-4000-8000-00000000c501') then
    raise exception 'a published recipe is invisible to signed-in users';
  end if;
end $$;

reset role;
select set_config('request.jwt.claim.sub', '', true);
rollback;
select 'access hardening: ok';

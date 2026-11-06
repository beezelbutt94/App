\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at)
  values('00000000-0000-4000-8000-00000000c201','draft-quota@example.invalid',now());
insert into public.profiles(id) values('00000000-0000-4000-8000-00000000c201') on conflict do nothing;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000c201',true);
do $$
declare i integer;
begin
  for i in 1..200 loop
    insert into public.personal_recipe_drafts(owner_id,title)
    values('00000000-0000-4000-8000-00000000c201','Боб чорба');
  end loop;
  begin
    insert into public.personal_recipe_drafts(owner_id,title)
    values('00000000-0000-4000-8000-00000000c201','Непозволена рецепта');
    raise exception '201st direct Supabase insert bypassed quota';
  exception when check_violation then null;
  end;
  if (select count(*) from public.personal_recipe_drafts
      where owner_id='00000000-0000-4000-8000-00000000c201') <> 200 then
    raise exception 'quota did not preserve exactly 200 drafts';
  end if;
end $$;
delete from public.personal_recipe_drafts where id=(
  select id from public.personal_recipe_drafts
  where owner_id='00000000-0000-4000-8000-00000000c201' limit 1);
insert into public.personal_recipe_drafts(owner_id,title)
  values('00000000-0000-4000-8000-00000000c201','Рецепта след изтриване');
do $$
begin
  if (select count(*) from public.personal_recipe_drafts
      where owner_id='00000000-0000-4000-8000-00000000c201') <> 200 then
    raise exception 'deleted slot was not reusable';
  end if;
end $$;
-- The trigger must not leak quota status through error differences.
-- From user c202, inserting for a full victim and an empty victim
-- must always fail as an ownership violation, before any quota count.
reset role;
insert into auth.users(id,email,email_confirmed_at)
values ('00000000-0000-4000-8000-00000000c202','draft-attacker@example.invalid',now()),
       ('00000000-0000-4000-8000-00000000c203','draft-empty-victim@example.invalid',now());
insert into public.profiles(id) values
('00000000-0000-4000-8000-00000000c202'),
('00000000-0000-4000-8000-00000000c203') on conflict do nothing;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000c202',true);
do $quota_leak_check$
declare target uuid;
begin
  foreach target in array array[
    '00000000-0000-4000-8000-00000000c201'::uuid,
    '00000000-0000-4000-8000-00000000c203'::uuid
  ] loop
    begin
      insert into public.personal_recipe_drafts(owner_id,title)
      values(target,'Чужда чернова');
      raise exception 'Foreign draft unexpectedly accepted';
    exception when insufficient_privilege then null;
    end;
  end loop;
end $quota_leak_check$;
rollback;
select 'personal recipe draft quota: ok';

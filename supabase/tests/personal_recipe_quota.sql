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
rollback;
select 'personal recipe draft quota: ok';

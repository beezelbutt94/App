-- Staff policy integration: synthetic identities only, all fixtures rolled back.
-- Tests both MFA assurance and live database revocation, not just a client marker.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at)
values
  ('00000000-0000-4000-8000-000000008801','staff-author@example.invalid',now()),
  ('00000000-0000-4000-8000-000000008802','staff-moderator@example.invalid',now())
on conflict do nothing;
insert into public.profiles(id,email)
values
  ('00000000-0000-4000-8000-000000008801','staff-author@example.invalid'),
  ('00000000-0000-4000-8000-000000008802','staff-moderator@example.invalid')
on conflict do nothing;
insert into public.staff_access(user_id,role,permissions,active,granted_by)
values ('00000000-0000-4000-8000-000000008802','moderator',
  array['community.moderate']::text[],true,'00000000-0000-4000-8000-000000008802')
on conflict do nothing;
insert into public.forum_posts(id,author_id,title,body,status)
values('00000000-0000-4000-8000-000000008803',
  '00000000-0000-4000-8000-000000008801','Pending staff moderation test','Synthetic private item','pending');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000008802',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000008802","role":"authenticated","aal":"aal1"}',true);
do $$
begin
  if public.staff_can('community.moderate') then raise exception 'AAL1 staff authorized'; end if;
  if exists (select 1 from public.forum_posts where id='00000000-0000-4000-8000-000000008803')
  then raise exception 'AAL1 could read pending moderation'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000008802","role":"authenticated","aal":"aal2"}',true);
do $$
declare affected integer;
begin
  if not public.staff_can('community.moderate') then raise exception 'Approved AAL2 staff denied'; end if;
  if public.staff_can('billing.grant') then raise exception 'Moderator escalated into billing'; end if;
  if (select count(*) from public.forum_posts where id='00000000-0000-4000-8000-000000008803') <> 1
  then raise exception 'AAL2 moderator could not read pending post'; end if;
  update public.forum_posts set status='hidden',reviewed_at=now()
    where id='00000000-0000-4000-8000-000000008803';
  get diagnostics affected=row_count;
  if affected <> 1 then raise exception 'Approved moderator cannot moderate'; end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from public.staff_moderation_audit
     where actor_id='00000000-0000-4000-8000-000000008802'
       and object_kind='forum_posts'
       and object_id='00000000-0000-4000-8000-000000008803'
       and old_status='pending' and new_status='hidden') <> 1
 then raise exception 'Moderation audit marker missing'; end if;
end $$;
update public.staff_access set active=false,revoked_at=now()
where user_id='00000000-0000-4000-8000-000000008802';
set local role authenticated;
do $$
begin
  if public.staff_can('community.moderate') then raise exception 'Revoked staff still authorized'; end if;
  if exists(select 1 from public.forum_posts where id='00000000-0000-4000-8000-000000008803')
  then raise exception 'Revoked staff still reads hidden content'; end if;
end $$;
reset role;
rollback;
select 'staff RBAC: ok';

-- Founder complimentary access regression: transaction is rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000009801','complimentary-recipient@example.invalid',now())
on conflict do nothing;
insert into public.profiles(id,email) values
 ('00000000-0000-4000-8000-000000009801','complimentary-recipient@example.invalid')
on conflict do nothing;
do $$
begin
 if not exists (select 1 from public.staff_access where role='owner' and active) then
   insert into auth.users(id,email,email_confirmed_at) values
     ('00000000-0000-4000-8000-000000009802','complimentary-owner@example.invalid',now())
   on conflict do nothing;
   insert into public.profiles(id,email) values
     ('00000000-0000-4000-8000-000000009802','complimentary-owner@example.invalid')
   on conflict do nothing;
   insert into public.staff_access(user_id,staff_marker,role,permissions,active,granted_by)
     values('00000000-0000-4000-8000-000000009802','KYM-OWN-AABBCCDDEEFF0011',
       'owner',array[]::text[],true,'00000000-0000-4000-8000-000000009802');
 end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009801',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000009801","role":"authenticated","aal":"aal2"}',true);
do $$
declare denied boolean:=false;
begin
 begin
   perform public.owner_grant_complimentary_access('complimentary-recipient@example.invalid',30,'Not authorized');
 exception when insufficient_privilege then denied:=true;
 end;
 if not denied then raise exception 'Recipient could grant own Premium'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',s.user_id::text,true)
from public.staff_access s where s.role='owner' and s.active limit 1;
select set_config('request.jwt.claims',
  json_build_object('sub',s.user_id,'role','authenticated','aal','aal1')::text,true)
from public.staff_access s where s.role='owner' and s.active limit 1;
set local role authenticated;
do $$
declare denied boolean:=false;
begin
 begin
   perform public.owner_grant_complimentary_access('complimentary-recipient@example.invalid',30,'Owner without second factor');
 exception when insufficient_privilege then denied:=true;
 end;
 if not denied then raise exception 'AAL1 owner granted Premium'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  json_build_object('sub',s.user_id,'role','authenticated','aal','aal2')::text,true)
from public.staff_access s where s.role='owner' and s.active limit 1;
set local role authenticated;
do $$
declare expiry timestamptz;
begin
  if public.has_active_subscription('00000000-0000-4000-8000-000000009801') then
    raise exception 'Recipient had Premium before grant';
  end if;
  expiry:=public.owner_grant_complimentary_access('complimentary-recipient@example.invalid',
    30,'Owner-approved QA complimentary entitlement');
  if expiry <= now() or expiry > now() + interval '31 days' then
    raise exception 'Invalid Premium expiry';
  end if;
  if not public.has_active_subscription('00000000-0000-4000-8000-000000009801') then
    raise exception 'Premium entitlement not recognized';
  end if;
  if public.owner_revoke_complimentary_access(
    '00000000-0000-4000-8000-000000009801','Owner approved QA revocation') is not true
  then raise exception 'Revocation failed'; end if;
  if public.has_active_subscription('00000000-0000-4000-8000-000000009801') then
    raise exception 'Revoked Premium still active';
  end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.complimentary_access_audit
    where user_id='00000000-0000-4000-8000-000000009801' and event in ('grant','revoke'))<>2
  then raise exception 'Premium grant/revoke audit incomplete'; end if;
end $$;
rollback;
select 'complimentary owner grants: ok';

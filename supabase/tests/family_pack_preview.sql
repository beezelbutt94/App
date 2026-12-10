-- Disposable PostgreSQL 17 only. auth.jwt is the simulated token context for the CI stub.
\set ON_ERROR_STOP on
begin;
do $setup$ begin
  if to_regprocedure('auth.jwt()') is null then
    execute $fn$create function auth.jwt() returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    $$$fn$;
  end if;
end $setup$;
\ir ../optional/family_pack_preview.sql
savepoint pack_base;

insert into auth.users (id, email, email_confirmed_at) values
  ('92aaaaaa-0000-4000-8000-000000000001', 'pack-a@example.invalid', now()),
  ('92aaaaaa-0000-4000-8000-000000000002', 'pack-b@example.invalid', now());
insert into public.profiles (id, email) values
  ('92aaaaaa-0000-4000-8000-000000000001', 'pack-a@example.invalid'),
  ('92aaaaaa-0000-4000-8000-000000000002', 'pack-b@example.invalid')
on conflict (id) do nothing;

insert into auth.users (id, email) values
  ('92aaaaaa-0000-4000-8000-000000000003', 'pack-unverified@example.invalid');
insert into public.profiles (id) values ('92aaaaaa-0000-4000-8000-000000000003') on conflict (id) do nothing;
insert into auth.sessions (id, user_id) values
  ('92aaaaaa-0000-4000-8000-000000000011', '92aaaaaa-0000-4000-8000-000000000001'),
  ('92aaaaaa-0000-4000-8000-000000000012', '92aaaaaa-0000-4000-8000-000000000002'),
  ('92aaaaaa-0000-4000-8000-000000000013', '92aaaaaa-0000-4000-8000-000000000003');
set local request.jwt.claims = '{"session_id":"92aaaaaa-0000-4000-8000-000000000011","is_anonymous":false}';

set local role authenticated;
set local request.jwt.claim.sub = '92aaaaaa-0000-4000-8000-000000000001';
do $$
begin
  begin
    insert into public.family_pack_interest (user_id, contact_requested)
    values ('92aaaaaa-0000-4000-8000-000000000001', true);
    raise exception 'disabled pilot accepted a request';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
update public.family_pack_pilot_state set accepting_interest = true where singleton;
set local role authenticated;
insert into public.family_pack_interest (user_id, contact_requested)
values ('92aaaaaa-0000-4000-8000-000000000001', true);

do $$
begin
  begin
    insert into public.family_pack_interest (user_id, contact_requested)
    values ('92aaaaaa-0000-4000-8000-000000000001', true);
    raise exception 'duplicate accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.family_pack_interest (user_id, contact_requested)
    values ('92aaaaaa-0000-4000-8000-000000000002', true);
    raise exception 'cross-account insert accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform user_id from public.family_pack_interest;
    raise exception 'client read accepted';
  exception when insufficient_privilege then null;
  end;
  if has_column_privilege('authenticated', 'public.family_pack_interest', 'offer_eur', 'INSERT')
     or has_table_privilege('anon', 'public.family_pack_interest', 'INSERT, SELECT') then
    raise exception 'unexpected client privileges';
  end if;
end;
$$;

set local request.jwt.claim.sub = '92aaaaaa-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"is_anonymous":true}';
do $$
begin
  begin
    insert into public.family_pack_interest (user_id, contact_requested)
    values ('92aaaaaa-0000-4000-8000-000000000002', true);
    raise exception 'anonymous identity accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
update auth.sessions set not_after = now() - interval '1 minute' where id = '92aaaaaa-0000-4000-8000-000000000012';
set local role authenticated;
set local request.jwt.claim.sub = '92aaaaaa-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"session_id":"92aaaaaa-0000-4000-8000-000000000012","is_anonymous":false}';
do $$
begin
  begin
    insert into public.family_pack_interest (user_id, contact_requested)
    values ('92aaaaaa-0000-4000-8000-000000000002', true);
    raise exception 'expired session accepted a direct Data API insert';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
delete from auth.sessions where id = '92aaaaaa-0000-4000-8000-000000000012';
set local role authenticated;
do $$
begin
  begin
    insert into public.family_pack_interest (user_id, contact_requested)
    values ('92aaaaaa-0000-4000-8000-000000000002', true);
    raise exception 'revoked session accepted a direct Data API insert';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claim.sub = '92aaaaaa-0000-4000-8000-000000000003';
set local request.jwt.claims = '{"session_id":"92aaaaaa-0000-4000-8000-000000000013","is_anonymous":false}';
do $$
begin
  begin
    insert into public.family_pack_interest (user_id, contact_requested)
    values ('92aaaaaa-0000-4000-8000-000000000003', true);
    raise exception 'unverified email accepted a direct Data API insert';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
insert into auth.sessions (id, user_id) values ('92aaaaaa-0000-4000-8000-000000000012', '92aaaaaa-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claim.sub = '92aaaaaa-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"session_id":"92aaaaaa-0000-4000-8000-000000000012","is_anonymous":false}';
insert into public.family_pack_interest (user_id, contact_requested) values ('92aaaaaa-0000-4000-8000-000000000002', true);

reset role;
delete from auth.sessions where user_id = '92aaaaaa-0000-4000-8000-000000000001';
delete from auth.users where id = '92aaaaaa-0000-4000-8000-000000000001';
do $$
begin
  if exists(select 1 from public.family_pack_interest where user_id = '92aaaaaa-0000-4000-8000-000000000001') then
    raise exception 'interest survived removal of account';
  end if;
end;
$$;
rollback to pack_base;

insert into auth.users (id, email, email_confirmed_at) values
  ('92bbbbbb-0000-4000-8000-000000000001', 'operator@example.invalid', now()),
  ('92bbbbbb-0000-4000-8000-000000000002', 'reader@example.invalid', now());
insert into public.profiles (id, email) values
  ('92bbbbbb-0000-4000-8000-000000000001', 'operator@example.invalid'),
  ('92bbbbbb-0000-4000-8000-000000000002', 'reader@example.invalid')
on conflict (id) do nothing;
insert into auth.sessions (id, user_id) values
  ('92bbbbbb-0000-4000-8000-000000000011', '92bbbbbb-0000-4000-8000-000000000001'),
  ('92bbbbbb-0000-4000-8000-000000000012', '92bbbbbb-0000-4000-8000-000000000002');
insert into public.user_roles (user_id, role) values
  ('92bbbbbb-0000-4000-8000-000000000001', 'family_pack');
insert into public.family_pack_interest (user_id, contact_requested) values
  ('92bbbbbb-0000-4000-8000-000000000002', true);

set local role authenticated;
set local request.jwt.claim.sub = '92bbbbbb-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"session_id":"92bbbbbb-0000-4000-8000-000000000011"}';
do $$
begin
  if not public.can_operate_family_pack() then raise exception 'operator denied'; end if;
  if (select count(*) from public.family_pack_operator_requests()) <> 1 then raise exception 'missing request'; end if;
  if not public.family_pack_mark_withdrawn('92bbbbbb-0000-4000-8000-000000000002') then raise exception 'withdrawal refused'; end if;
  if public.family_pack_mark_withdrawn('92bbbbbb-0000-4000-8000-000000000002') then raise exception 'duplicate withdrawal'; end if;
end;
$$;

set local request.jwt.claim.sub = '92bbbbbb-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"session_id":"92bbbbbb-0000-4000-8000-000000000012"}';
do $$
begin
  begin
    perform public.family_pack_operator_requests();
    raise exception 'ordinary account read requests';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
delete from public.user_roles where user_id = '92bbbbbb-0000-4000-8000-000000000001' and role = 'family_pack';
set local role authenticated;
set local request.jwt.claim.sub = '92bbbbbb-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"session_id":"92bbbbbb-0000-4000-8000-000000000011"}';
do $$
begin
  if public.can_operate_family_pack() then raise exception 'revoked access persisted'; end if;
  begin
    perform public.family_pack_operator_requests();
    raise exception 'revoked account could read';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.family_pack_mark_withdrawn('92bbbbbb-0000-4000-8000-000000000002');
    raise exception 'revoked account could write';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
do $$
begin
  if (select count(*) from public.admin_audit where action = 'pack.mark_withdrawn'
      and target_user_id = '92bbbbbb-0000-4000-8000-000000000002') <> 1 then raise exception 'invalid audit count'; end if;
end;
$$;

insert into public.user_roles (user_id, role, expires_at) values
  ('92bbbbbb-0000-4000-8000-000000000001','family_pack',now()-interval '1 minute');
set local role authenticated;
do $$ begin
  if public.can_operate_family_pack() then raise exception 'expired role permitted'; end if;
end $$;
reset role;
delete from public.user_roles where user_id = '92bbbbbb-0000-4000-8000-000000000001' and role = 'family_pack';
-- Restore the staff grant but remove the session. The stale token must still be rejected.
insert into public.user_roles (user_id, role) values ('92bbbbbb-0000-4000-8000-000000000001','family_pack');
delete from auth.sessions where id = '92bbbbbb-0000-4000-8000-000000000011';
set local role authenticated;
do $$ begin
  if public.can_operate_family_pack() then raise exception 'signed-out operator permitted'; end if;
  begin
    perform public.family_pack_operator_requests();
    raise exception 'signed-out operator could read';
  exception when insufficient_privilege then null; end;
  begin
    perform public.family_pack_mark_withdrawn('92bbbbbb-0000-4000-8000-000000000002');
    raise exception 'signed-out operator could write';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'family pack preview: ok';

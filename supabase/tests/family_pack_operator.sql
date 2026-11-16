begin;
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
rollback;
select 'family pack operator: ok';

begin;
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
rollback;
select 'family pack interest: ok';

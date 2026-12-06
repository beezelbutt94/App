-- Disposable synthetic PostgreSQL 17 only. Do not run on a hosted project.
\set ON_ERROR_STOP on
begin;
set local plpgsql.check_asserts = on;
alter table auth.users add column if not exists banned_until timestamptz;
do $setup$ begin
  if to_regprocedure('auth.jwt()') is null then
    execute $fn$create function auth.jwt() returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    $$$fn$;
  end if;
end $setup$;
\ir ../optional/browser_link_qa.sql
\ir ../optional/browser_link_qa.sql
insert into auth.users(id,email,email_confirmed_at) values
('1bcaa810-a655-4cbb-a908-cf26c0a50001','link-a@example.test', now()),
('1bcaa810-a655-4cbb-a908-cf26c0a50002','link-b@example.test', now());
insert into public.profiles(id,email) select id,email from auth.users
where email in ('link-a@example.test','link-b@example.test') on conflict(id) do nothing;
insert into auth.sessions(id,user_id) values
('1bcaa810-a655-4cbb-a908-cf26c0a51111','1bcaa810-a655-4cbb-a908-cf26c0a50001'),
('1bcaa810-a655-4cbb-a908-cf26c0a52222','1bcaa810-a655-4cbb-a908-cf26c0a50001'),
('1bcaa810-a655-4cbb-a908-cf26c0a53333','1bcaa810-a655-4cbb-a908-cf26c0a50002');
create function public.test_link_session(n int, issuer text default 'https://bzetosmkckoqnbcrgmwd.supabase.co/auth/v1')
returns void language plpgsql as $$
declare uid text := '1bcaa810-a655-4cbb-a908-cf26c0a5000'||(case when n=3 then '2' else '1' end);
begin
  perform set_config('request.jwt.claim.sub', uid,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated',
    'iss',issuer,'session_id','1bcaa810-a655-4cbb-a908-cf26c0a5'||repeat(n::text,4))::text,true);
end $$;
grant execute on function public.test_link_session(int,text) to authenticated;
do $$begin
  assert not has_function_privilege('anon','public.qa_browser_link(text,uuid,text)','execute');
  assert not has_function_privilege('service_role','public.qa_browser_link(text,uuid,text)','execute');
  assert not has_table_privilege('authenticated','browser_link_qa.links','select');
end$$;
set local role authenticated;
do $$declare challenge jsonb; ticket uuid; qr text; pin text; begin
  perform public.test_link_session(1,'https://example.invalid/auth/v1');
  begin
    perform public.qa_browser_link('create');
    raise exception 'accepted wrong issuer';
  exception when insufficient_privilege then null; end;
  perform public.test_link_session(1);
  challenge := public.qa_browser_link('create');
  ticket := (challenge->>'ticket')::uuid;
  qr := challenge->>'code';
  assert length(qr)=32;
  assert public.qa_browser_link('claim',null,qr)->>'phase'='denied';
  perform public.test_link_session(3);
  assert public.qa_browser_link('claim',null,qr)->>'phase'='denied';
  assert public.qa_browser_link('status')->>'phase'='closed';
  perform public.test_link_session(2);
  pin := public.qa_browser_link('claim',null,qr)->>'code';
  assert length(pin)=6;
  assert public.qa_browser_link('claim',null,qr)->>'phase'='denied';
  assert public.qa_browser_link('confirm',ticket,pin)->>'phase'='denied';
  perform public.test_link_session(1);
  assert not (public.qa_browser_link('status') ? 'code');
  assert public.qa_browser_link('confirm',gen_random_uuid(),pin)->>'phase'='denied';
  assert public.qa_browser_link('confirm',ticket,pin)->>'phase'='linked';
  assert public.qa_browser_link('confirm',ticket,pin)->>'phase'='denied';
  assert public.qa_browser_link('create')->>'phase'='denied';
  perform public.test_link_session(2);
  assert public.qa_browser_link('status')->>'side'='receiver';
end $$;
reset role;
update auth.sessions set not_after=now() where id='1bcaa810-a655-4cbb-a908-cf26c0a52222';
set local role authenticated;
do $$begin
  perform public.test_link_session(2);
  begin
    perform public.qa_browser_link('status');
    raise exception 'accepted expired session';
  exception when insufficient_privilege then null; end;
  perform public.test_link_session(1);
  assert public.qa_browser_link('status')->>'phase'='closed';
end$$;
reset role;
update auth.sessions set not_after=null where id='1bcaa810-a655-4cbb-a908-cf26c0a52222';
delete from browser_link_qa.links where account='1bcaa810-a655-4cbb-a908-cf26c0a50001';
set local role authenticated;
do $$declare a jsonb; begin
  perform public.test_link_session(1);
  a := public.qa_browser_link('create');
  perform public.test_link_session(2);
  for i in 1..5 loop
    assert public.qa_browser_link('claim',null,'bad')->>'phase'='denied';
  end loop;
  assert public.qa_browser_link('claim',null,a->>'code')->>'phase'='denied';
  assert public.qa_browser_link('create')->>'phase'='denied';
  assert public.qa_browser_link('status')->>'phase'='closed';
end$$;
reset role;
delete from browser_link_qa.links where account='1bcaa810-a655-4cbb-a908-cf26c0a50001';
set local role authenticated;
do $$declare a jsonb; pin text; begin
  perform public.test_link_session(1);
  a := public.qa_browser_link('create');
  perform public.test_link_session(2);
  pin := public.qa_browser_link('claim',null,a->>'code')->>'code';
  perform public.test_link_session(1);
  assert public.qa_browser_link('confirm',(a->>'ticket')::uuid,
    case when pin='000000' then '000001' else '000000' end)->>'phase'='denied';
  assert public.qa_browser_link('confirm',(a->>'ticket')::uuid,pin)->>'phase'='denied';
  assert public.qa_browser_link('status')->>'phase'='closed';
end$$;
reset role;
delete from browser_link_qa.links where account='1bcaa810-a655-4cbb-a908-cf26c0a50001';
set local role authenticated;
do $$begin
  perform public.test_link_session(1);
  assert public.qa_browser_link('create')->>'phase'='pending';
end$$;
reset role;
update browser_link_qa.links set expires=now(),created=now()-interval '5 minutes'
  where account='1bcaa810-a655-4cbb-a908-cf26c0a50001';
set local role authenticated;
do $$declare a jsonb; begin
  assert public.qa_browser_link('status')->>'phase'='closed';
  a := public.qa_browser_link('create');
  assert a->>'phase'='pending';
  perform public.test_link_session(2);
  assert public.qa_browser_link('cancel',gen_random_uuid())->>'phase'='denied';
  assert public.qa_browser_link('cancel',(a->>'ticket')::uuid)->>'phase'='closed';
  assert public.qa_browser_link('claim',null,a->>'code')->>'phase'='denied';
end$$;
reset role;
rollback;
select 'browser link: ok';

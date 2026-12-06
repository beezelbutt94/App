-- Isolated QA only. Run as one transaction. No menu, role or session access relies on this marker.
create schema if not exists browser_link_qa;
revoke all on schema browser_link_qa from public, anon, authenticated, service_role;
grant usage on schema browser_link_qa to authenticated;
create table if not exists browser_link_qa.links (
  account uuid primary key references auth.users(id) on delete cascade,
  request_id uuid not null,
  issuer uuid not null,
  receiver uuid check (issuer <> receiver),
  created timestamptz not null,
  expires timestamptz not null,
  phase text not null check (phase in ('pending','claimed','linked','closed')),
  proof bytea,
  failures int not null default 0
);
alter table browser_link_qa.links enable row level security;
revoke all on browser_link_qa.links from public, anon, authenticated, service_role;

-- Never take account or session IDs from arguments. Lock the account even on
-- first use. Two simultaneous scans or confirmations cannot both win.
create or replace function browser_link_qa.command(op text, ticket uuid, value_in text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  claims jsonb := auth.jwt();
  owner_id uuid := auth.uid();
  myself uuid := (claims->>'session_id')::uuid;
  current_time_utc timestamptz;
  item browser_link_qa.links;
  plain text;
  extras jsonb := '{}'::jsonb;
  closed constant jsonb := '{"phase":"closed"}';
  denied constant jsonb := '{"phase":"denied"}';
begin
  if owner_id is null or myself is null
     or claims->>'iss' is distinct from 'https://bzetosmkckoqnbcrgmwd.supabase.co/auth/v1'
     or claims->>'role' is distinct from 'authenticated'
     or claims->>'sub' is distinct from owner_id::text
     or coalesce(claims->>'is_anonymous','false') <> 'false'
     or public.is_blocked(owner_id)
     or not exists(select 1 from auth.users u where u.id=owner_id
       and u.email_confirmed_at is not null
       and coalesce(u.banned_until, '-infinity') <= now())
  then raise insufficient_privilege; end if;

  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 5819));
  current_time_utc := clock_timestamp();
  if not exists (select 1 from auth.sessions where id=myself and user_id=owner_id
       and (not_after is null or not_after>current_time_utc)) then raise insufficient_privilege; end if;
  select * into item from browser_link_qa.links where account=owner_id for update;
  if found and item.phase <> 'closed' and (item.expires<=current_time_utc or
    (select count(*) from auth.sessions where user_id=owner_id and id in (item.issuer,item.receiver)
      and (not_after is null or not_after>current_time_utc)) <> (case when item.receiver is null then 1 else 2 end))
  then
    update browser_link_qa.links set phase='closed', proof=null, receiver=null where account=owner_id;
    item.phase := 'closed';
  end if;

  if op='create' then
    if item.account is not null and (item.phase<>'closed' or
       item.created > current_time_utc-interval '30 seconds') then return denied; end if;
    plain := replace(gen_random_uuid()::text,'-','');
    delete from browser_link_qa.links where account=owner_id;
    insert into browser_link_qa.links (account, request_id, issuer, created, expires, phase, proof)
      values (owner_id,gen_random_uuid(),myself,current_time_utc,current_time_utc+interval '5 minutes',
        'pending',sha256(convert_to(plain,'UTF8'))) returning * into item;
    extras := jsonb_build_object('code',plain);
  elsif op='status' then
    if item.account is null or item.phase='closed' then return closed; end if;
  elsif op='claim' then
    if item.phase is distinct from 'pending' or item.issuer=myself then return denied; end if;
    if value_in is null or length(value_in)<>32 or item.proof is distinct from sha256(convert_to(value_in,'UTF8')) then
      update browser_link_qa.links set failures=failures+1,
        phase=case when failures>=4 then 'closed' else phase end,
        proof=case when failures>=4 then null else proof end where account=owner_id;
      return denied;
    end if;
    -- Only the claiming browser receives this value, and only once.
    plain := lpad((('x'||left(gen_random_uuid()::text,8))::bit(32)::bigint % 1000000)::text,6,'0');
    update browser_link_qa.links set phase='claimed', receiver=myself,
      proof=sha256(convert_to(request_id::text||plain,'UTF8'))
      where account=owner_id returning * into item;
    extras := jsonb_build_object('code',plain);
  elsif op='confirm' then
    if item.phase is distinct from 'claimed' or ticket is distinct from item.request_id
      or myself<>item.issuer then return denied; end if;
    if value_in is null or length(value_in)<>6 or
      item.proof is distinct from sha256(convert_to(ticket::text||value_in,'UTF8')) then
      update browser_link_qa.links set phase='closed', proof=null, receiver=null where account=owner_id;
      return denied;
    end if;
    update browser_link_qa.links set phase='linked', expires=current_time_utc+interval '24 hours', proof=null
      where account=owner_id returning * into item;
  elsif op='cancel' and ticket=item.request_id then
    -- Any verified session of this account may revoke. Keep the creation cooldown.
    update browser_link_qa.links set phase='closed', proof=null, receiver=null where account=owner_id;
    return closed;
  else
    return denied;
  end if;
  return jsonb_build_object('phase',item.phase,'ticket',item.request_id,'expires',item.expires,
    'side',case when myself=item.issuer then 'issuer' when myself=item.receiver then 'receiver' else 'other' end) || extras;
end $$;

revoke all on function browser_link_qa.command(text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function browser_link_qa.command(text,uuid,text) to authenticated;
create or replace function public.qa_browser_link(op text, ticket uuid default null, value_in text default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select browser_link_qa.command(op,ticket,value_in) $$;
revoke all on function public.qa_browser_link(text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.qa_browser_link(text,uuid,text) to authenticated;

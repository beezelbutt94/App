begin;
do $$
declare a jsonb; rid uuid;
begin
  a := public.board_audit_basket('[{"packs":3,"price_eur":0.1},{"packs":2,"price_eur":1.255}]', 3);
  if (a->>'total_eur')::numeric <> 2.81 or (a->>'reference_total_bgn')::numeric <> 5.50 or not (a->>'within_budget')::boolean then
    raise exception 'numeric line rounding or BGN reference conversion failed: %', a;
  end if;
  if (public.board_audit_basket('[{"packs":2,"price_eur":2}]', 3)->>'within_budget')::boolean then
    raise exception 'over-budget basket accepted';
  end if;
  begin
    perform public.board_audit_basket('[{"packs":-1,"price_eur":2}]', 3);
    raise exception 'negative count accepted';
  exception when raise_exception then
    if sqlerrm = 'negative count accepted' then raise; end if;
  end;
  if has_table_privilege('anon', 'public.board_content_drafts', 'select') or
    has_table_privilege('authenticated', 'public.board_content_drafts', 'select') or
    has_function_privilege('authenticated', 'public.board_audit_basket(jsonb,numeric)', 'execute') or
    has_function_privilege('anon', 'public.board_claim_cmo_run()', 'execute') then
    raise exception 'board data escaped server boundary';
  end if;
  if not has_function_privilege('service_role', 'public.match_nearest_store(double precision,double precision)', 'execute') then
    raise exception 'server store-match RPC grant missing';
  end if;
  insert into public.board_request_nonces(nonce) values ('11111111-2222-4333-8444-555555555555');
  begin
    insert into public.board_request_nonces(nonce) values ('11111111-2222-4333-8444-555555555555');
    raise exception 'replay accepted';
  exception when unique_violation then null;
  end;
  delete from public.board_cmo_runs;
  for i in 1..3 loop
    if public.board_claim_cmo_run() is null then raise exception 'daily slot missing'; end if;
  end loop;
  if public.board_claim_cmo_run() is not null then raise exception 'daily cap exceeded'; end if;
end $$;

-- Real trigger: historical comparable price -> exactly 90% drop -> immediately quarantined.
insert into auth.users(id, email) values ('11111111-2222-4333-8444-777777777777', 'board-test@example.invalid');
insert into auth.sessions(id, user_id, not_after) values ('11111111-2222-4333-8444-888888888888',
  '11111111-2222-4333-8444-777777777777', now() + interval '1 hour');
do $$ begin
  if not public.board_dashboard_session_live('11111111-2222-4333-8444-777777777777', '11111111-2222-4333-8444-888888888888') or
    public.board_dashboard_session_live('11111111-2222-4333-8444-666666666666', '11111111-2222-4333-8444-888888888888') then
    raise exception 'session ownership was not enforced';
  end if;
end $$;
update auth.sessions set not_after = now() - interval '1 hour' where id = '11111111-2222-4333-8444-888888888888';
do $$ begin
  if public.board_dashboard_session_live('11111111-2222-4333-8444-777777777777', '11111111-2222-4333-8444-888888888888') then
    raise exception 'expired session remained active';
  end if;
end $$;
delete from auth.sessions where id = '11111111-2222-4333-8444-888888888888';
do $$ begin
  if public.board_dashboard_session_live('11111111-2222-4333-8444-777777777777', '11111111-2222-4333-8444-888888888888') then
    raise exception 'revoked session remained active';
  end if;
end $$;
insert into public.products (id, chain_code, external_code, raw_name, ingredient_id, pack_size, pack_unit)
values ('11111111-2222-4333-8444-666666666666', 'lidl', 'board-test-product', 'Test rice 1kg', 'rice', 1, 'kg');
insert into public.prices(product_id, price_eur, valid_from, observed_at, source)
values ('11111111-2222-4333-8444-666666666666', 10, current_date - 2, now() - interval '2 days', 'scraper');
insert into public.prices(product_id, price_eur, valid_from, observed_at, source)
values ('11111111-2222-4333-8444-666666666666', 1, current_date, now(), 'scraper');
do $$ begin
  if not exists (select 1 from public.prices where product_id='11111111-2222-4333-8444-666666666666'
    and price_eur=1 and quarantined and quarantine_reason like 'CEO tripwire:%') then
    raise exception '90 percent drop was not quarantined';
  end if;
end $$;
rollback;
select 'expert board: ok';

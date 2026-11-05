-- PR-001 acceptance tests: raw immutability, idempotency, price tripwire, source provenance and privilege isolation.
begin;
insert into public.products(id,chain_code,external_code,raw_name)
values('13333333-2222-4333-8333-111111111111','lidl','pr001-fixture-product','PR001 test rice');
insert into public.prices(product_id,price_eur,valid_from,source,observed_at)
values('13333333-2222-4333-8333-111111111111',10,current_date-2,'scraper',now()-interval '2 days');

set local role service_role;
do $$
declare
  payload text;
  result jsonb;
  checksum text;
  i jsonb;
  before_prices int;
begin
  select count(*) into before_prices from public.prices
  where product_id='13333333-2222-4333-8333-111111111111';
  i:=jsonb_build_object('external_code','pr001-fixture-product','name','PR001 test rice',
      'price_eur',9.00,'valid_from',current_date::text,'valid_to',(current_date+6)::text);
  payload:=jsonb_build_object('run_id','pr001-fixture-run-good-01','chain_code','lidl',
      'status','COMPLETED','items',jsonb_build_array(i))::text;
  checksum:=encode(sha256(convert_to(payload,'UTF8')),'hex');
  result:=public.stage_tinyfish_run('pr001-fixture-run-good-01','lidl','https://www.lidl.bg/',payload,checksum);
  if result->>'state'<>'pending_review' or (result->>'quarantined')::int<>0 or
     (result->>'published_to_catalog')::boolean then
    raise exception 'Valid candidate was not safely staged: %', result;
  end if;
  if not exists(select 1 from public.tinyfish_ingestion_candidates
     where run_id='pr001-fixture-run-good-01' and status='pending_review'
       and allergen_evidence_status='unverified') then
    raise exception 'Candidate or default unknown allergen state missing';
  end if;
  result:=public.stage_tinyfish_run('pr001-fixture-run-good-01','lidl','https://www.lidl.bg/',payload,checksum);
  if result->>'state'<>'duplicate' or (select count(*) from public.tinyfish_ingestion_candidates
      where run_id='pr001-fixture-run-good-01')<>1 then
    raise exception 'Repeated identical run was not idempotent';
  end if;
  begin
    perform public.stage_tinyfish_run('pr001-fixture-run-good-01','lidl',
      'https://www.lidl.bg/',payload||' ',encode(sha256(convert_to(payload||' ','UTF8')),'hex'));
    raise exception 'Changed replay was allowed';
  exception when unique_violation then null;
  end;

  i:=jsonb_build_object('external_code','pr001-fixture-product','name','PR001 test rice',
      'price_eur',1.00,'valid_from',current_date::text,'valid_to',(current_date+6)::text);
  payload:=jsonb_build_object('run_id','pr001-fixture-run-drop-01','chain_code','lidl',
      'status','COMPLETED','items',jsonb_build_array(i))::text;
  result:=public.stage_tinyfish_run('pr001-fixture-run-drop-01','lidl','https://www.lidl.bg/',
      payload,encode(sha256(convert_to(payload,'UTF8')),'hex'));
  if (result->>'quarantined')::int<>1 or not exists(
    select 1 from public.tinyfish_ingestion_candidates where run_id='pr001-fixture-run-drop-01'
      and status='quarantined' and quarantine_reason='price_drop_over_80_percent') then
    raise exception '90%% price drop was not quarantined: %',result;
  end if;

  i:=jsonb_build_object('external_code','pr001-unmatched-product','name','Unknown test product',
      'price_eur',3.00,'valid_from',current_date::text,'valid_to',(current_date+6)::text);
  payload:=jsonb_build_object('run_id','pr001-fixture-run-unknown-01','chain_code','lidl',
      'status','COMPLETED','items',jsonb_build_array(i))::text;
  result:=public.stage_tinyfish_run('pr001-fixture-run-unknown-01','lidl','https://www.lidl.bg/',
      payload,encode(sha256(convert_to(payload,'UTF8')),'hex'));
  if (result->>'quarantined')::int<>1 or not exists(
    select 1 from public.tinyfish_ingestion_candidates where run_id='pr001-fixture-run-unknown-01'
      and quarantine_reason='unmatched_product') then
    raise exception 'Unknown product was silently trusted';
  end if;

  payload:=jsonb_build_object('run_id','pr001-fixture-run-nosource-01','chain_code','lidl',
      'status','COMPLETED','items',jsonb_build_array(
        jsonb_build_object('external_code','pr001-fixture-product','name','PR001 test rice',
        'price_eur',9.00,'valid_from',current_date::text,'valid_to',(current_date+6)::text)))::text;
  result:=public.stage_tinyfish_run('pr001-fixture-run-nosource-01','lidl',null,payload,
      encode(sha256(convert_to(payload,'UTF8')),'hex'));
  if (result->>'quarantined')::int<>1 then
    raise exception 'Missing evidence was not quarantined';
  end if;

  payload:=jsonb_build_object('run_id','pr001-fixture-run-wrongsite-01','chain_code','lidl',
      'status','COMPLETED','items',jsonb_build_array(
        jsonb_build_object('external_code','pr001-fixture-product','name','PR001 test rice',
        'price_eur',9.00,'valid_from',current_date::text,'valid_to',(current_date+6)::text)))::text;
  result:=public.stage_tinyfish_run('pr001-fixture-run-wrongsite-01','lidl',
      'https://unrelated.example/',payload,encode(sha256(convert_to(payload,'UTF8')),'hex'));
  if (result->>'quarantined')::int<>1 or not exists(
    select 1 from public.tinyfish_ingestion_candidates where run_id='pr001-fixture-run-wrongsite-01'
    and quarantine_reason='source_domain_mismatch') then
    raise exception 'Mismatched source host escaped quarantine';
  end if;

  payload:=jsonb_build_object('run_id','pr001-fixture-run-badwindow-01','chain_code','lidl',
      'status','COMPLETED','items',jsonb_build_array(
        jsonb_build_object('external_code','pr001-fixture-product','name','PR001 test rice',
        'price_eur',9.00,'valid_from',(current_date+6)::text,'valid_to',current_date::text)))::text;
  result:=public.stage_tinyfish_run('pr001-fixture-run-badwindow-01','lidl',
      'https://www.lidl.bg/',payload,encode(sha256(convert_to(payload,'UTF8')),'hex'));
  if (result->>'quarantined')::int<>1 or not exists(
    select 1 from public.tinyfish_ingestion_candidates where run_id='pr001-fixture-run-badwindow-01'
    and quarantine_reason='invalid_promotion_window') then
    raise exception 'Inverted promotion validity was not quarantined';
  end if;

  payload:=jsonb_build_object('run_id','pr001-fixture-run-badprice-01','chain_code','lidl',
      'status','COMPLETED','items',jsonb_build_array(
        jsonb_build_object('external_code','pr001-fixture-product','name','PR001 test rice',
        'price_eur',0.001,'valid_from',current_date::text,'valid_to',(current_date+6)::text)))::text;
  begin
    perform public.stage_tinyfish_run('pr001-fixture-run-badprice-01','lidl',
      'https://www.lidl.bg/',payload,encode(sha256(convert_to(payload,'UTF8')),'hex'));
    raise exception 'Fractional-cent candidate was accepted';
  exception when invalid_parameter_value then null;
  end;
  if exists(select 1 from public.tinyfish_ingestion_batches where run_id='pr001-fixture-run-badprice-01') then
    raise exception 'Failed validation was not atomic';
  end if;

  if (select count(*) from public.prices
      where product_id='13333333-2222-4333-8333-111111111111')<>before_prices then
    raise exception 'Staging unexpectedly published canonical price history';
  end if;
end $$;
reset role;
-- Elevated migration-owner UPDATE reaches the immutable trigger; the service-role test above
-- intentionally has no UPDATE grant and must not be used to infer trigger behavior.
do $$
begin
  begin
    update public.tinyfish_ingestion_raw_captures set original_body='tampered'
      where run_id='pr001-fixture-run-good-01';
    raise exception 'Immutable raw capture was updated';
  exception when object_not_in_prerequisite_state then null;
  end;
end $$;
do $$
begin
  if has_table_privilege('anon','public.tinyfish_ingestion_raw_captures','select') or
     has_table_privilege('authenticated','public.tinyfish_ingestion_candidates','select') or
     has_function_privilege('authenticated','public.stage_tinyfish_run(text,text,text,text,text)','execute') then
    raise exception 'Public or authenticated ingestion boundary leakage';
  end if;
end $$;
rollback;
select 'pr001 ingestion: ok';

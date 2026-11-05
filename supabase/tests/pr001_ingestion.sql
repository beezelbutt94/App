-- PR-001 clean-schema integration checks. Roll back all fixture writes.
do $$
declare t text;
begin
  foreach t in array array['retailer_ingestion_sources','ingestion_raw_observations',
    'ingestion_review_queue','ingestion_sync_outbox'] loop
    if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relrowsecurity) then
      raise exception 'Missing RLS on %',t;
    end if;
  end loop;
  if has_table_privilege('anon','public.ingestion_raw_observations','SELECT')
    or has_table_privilege('authenticated','public.ingestion_review_queue','SELECT')
    or has_table_privilege('koshiyam_scraper','public.ingestion_raw_observations','INSERT')
    or has_function_privilege('authenticated',
      'public.pr001_stage_tinyfish_run(text,text,text,jsonb)','EXECUTE') then
    raise exception 'PR-001 privileged intake is client-accessible';
  end if;
  if (select count(*) from public.retailer_ingestion_sources
      where chain_code in ('kaufland','lidl','billa','metro') and not crawling_enabled)<>4 then
    raise exception 'Retailer registry must begin permission-disabled for all four chains';
  end if;
end $$;

begin;
-- Three real historical observations are required before the >80% tripwire fires.
insert into public.products(chain_code,external_code,raw_name)
values ('lidl','pr001-fixture-cheese','PR001 synthetic test cheese');
insert into public.prices(product_id,price_eur,valid_from,valid_to,source,observed_at)
select p.id,10.00, current_date-d.n,current_date-d.n+1,'scraper',
  now()-(d.n||' days')::interval
from public.products p
cross join (values(9),(7),(5)) as d(n)
where p.chain_code='lidl' and p.external_code='pr001-fixture-cheese';
update public.retailer_ingestion_sources
  set crawling_enabled=true,permission_reviewed_at=now() where chain_code='lidl';

set local role service_role;
do $$
declare
  good_items jsonb;
  low_items jsonb;
  result jsonb;
  initial_prices bigint;
begin
  select count(*) into initial_prices from public.prices;
  good_items := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'external_code','pr001-fixture-cheese','name','Valid price','price_cents',1000,
    'valid_from',current_date::text,'valid_to',(current_date+6)::text,
    'raw_item',pg_catalog.jsonb_build_object('source','retailer','price_eur',10)));
  result := public.pr001_stage_tinyfish_run('pr001-test-valid-01','lidl',
    'https://www.lidl.bg/angebote',good_items);
  if result->>'state'<>'pending_review' or result->>'accepted'<>'1'
    or result->>'quarantined'<>'0' then
    raise exception 'Valid completed run not staged for review: %',result;
  end if;
  result := public.pr001_stage_tinyfish_run('pr001-test-valid-01','lidl',
    'https://www.lidl.bg/angebote',good_items);
  if result->>'duplicate'<>'true' then raise exception 'Identical replay not idempotent'; end if;

  begin
    perform public.pr001_stage_tinyfish_run('pr001-test-valid-01','lidl',
      'https://www.lidl.bg/angebote',pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('external_code','different','name','Mismatch','price_cents',1000)));
    raise exception 'Reused run with changed evidence was accepted';
  exception when unique_violation then null;
  end;

  low_items := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'external_code','pr001-fixture-cheese','name','Implausible cheap cheese','price_cents',100,
    'valid_from',current_date::text,'valid_to',(current_date+6)::text));
  result := public.pr001_stage_tinyfish_run('pr001-test-low-001','lidl',
    'https://www.lidl.bg/angebote',low_items);
  if result->>'state'<>'rejected' or result->>'quarantined'<>'1' then
    raise exception 'Price drop was not quarantined: %',result;
  end if;
  if not exists(select 1 from public.ingestion_review_queue q
      where q.run_id='pr001-test-low-001' and q.verdict='quarantined'
      and q.reason like '%price_drop_over_80_percent%') then
    raise exception 'Missing evidence of price tripwire';
  end if;

  result := public.pr001_stage_tinyfish_run('pr001-test-empty01','lidl',
    'https://www.lidl.bg/angebote','[]'::jsonb);
  if result->>'state'<>'empty' or result->>'accepted'<>'0' then
    raise exception 'Empty results should not mutate trusted prices';
  end if;
  result := public.pr001_stage_tinyfish_run('pr001-test-nodate1','lidl',
    'https://www.lidl.bg/angebote',pg_catalog.jsonb_build_array(
       pg_catalog.jsonb_build_object('external_code','nodate','name','Unverified dates','price_cents',900)));
  if result->>'state'<>'rejected' then raise exception 'No dates must be quarantined'; end if;
  if (select count(*) from public.prices)<>initial_prices then
    raise exception 'AI staging modified trusted prices';
  end if;
  if (select count(*) from public.ingestion_sync_outbox)<>0 then
    raise exception 'AI staging should not emit unapproved sync changes';
  end if;
end $$;
reset role;
-- Evidence is append-only even for privileged owner attempts.
do $$
begin
  begin
    update public.ingestion_raw_observations set product_name='tampered'
      where run_id='pr001-test-valid-01';
    raise exception 'Raw evidence was mutable';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
select 'pr001 ingestion: ok';

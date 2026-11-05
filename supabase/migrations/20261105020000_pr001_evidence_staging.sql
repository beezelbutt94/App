-- PR-001: immutable evidence boundary for retailer AI ingestion.
-- Preserve KZP/catalog tables. AI extraction can NEVER write trusted prices here.
create extension if not exists pgcrypto with schema extensions;

create table public.retailer_ingestion_sources (
  chain_code text primary key references public.chains(code),
  official_origin text not null check (official_origin ~ '^https://[a-z0-9.-]+$'),
  provider text not null default 'tinyfish' check (provider in ('tinyfish','firecrawl','browseract')),
  crawling_enabled boolean not null default false,
  permission_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint permission_requires_review check (not crawling_enabled or permission_reviewed_at is not null)
);
insert into public.retailer_ingestion_sources(chain_code,official_origin)
values ('kaufland','https://www.kaufland.bg'),
       ('lidl','https://www.lidl.bg'),
       ('billa','https://www.billa.bg'),
       ('metro','https://www.metro.bg')
on conflict (chain_code) do nothing;
-- Defaults are DISABLED until permissions/robots are verified for each provider.

alter table public.tinyfish_ingestion_batches
  add column if not exists payload_sha256 text,
  add column if not exists source_url text,
  add column if not exists quarantined_count integer not null default 0
    check (quarantined_count between 0 and 1000);

create table public.ingestion_raw_observations (
  run_id text not null references public.tinyfish_ingestion_batches(run_id) on delete restrict,
  ordinal integer not null check (ordinal between 0 and 999),
  external_code text not null check (char_length(external_code) between 1 and 128),
  product_name text not null check (char_length(product_name) between 1 and 300),
  price_cents integer not null check (price_cents between 5 and 50000),
  valid_from date,
  valid_to date,
  source_url text not null,
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object'),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  allergen_verification text not null default 'unverified'
    check (allergen_verification in ('unverified','verified')),
  observed_at timestamptz not null default now(),
  primary key (run_id,ordinal),
  unique (run_id,external_code)
);
create index ingestion_observations_recent_idx on public.ingestion_raw_observations(observed_at desc);

create table public.ingestion_review_queue (
  run_id text not null,
  ordinal integer not null,
  verdict text not null check (verdict in ('pending_review','quarantined','approved','rejected')),
  reason text not null default '',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (run_id,ordinal),
  foreign key (run_id,ordinal) references public.ingestion_raw_observations(run_id,ordinal) on delete restrict,
  constraint reviewed_only_after_decision check (
    (verdict in ('pending_review','quarantined') and reviewed_by is null and reviewed_at is null)
    or (verdict in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null))
);
create index ingestion_review_pending_idx on public.ingestion_review_queue(created_at)
  where verdict in ('pending_review','quarantined');

-- Prepared for a transactional, human-approved publication later. No automatic inserts.
create table public.ingestion_sync_outbox (
  id bigint generated always as identity primary key,
  run_id text not null,
  ordinal integer not null,
  entity text not null check (entity in ('product','offer')),
  entity_id text not null,
  change_version bigint not null check (change_version > 0),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (run_id,ordinal,entity,entity_id,change_version),
  foreign key (run_id,ordinal) references public.ingestion_review_queue(run_id,ordinal) on delete restrict
);

-- Per-item evidence is immutable even for a service-role process.
create function public.reject_ingestion_evidence_edit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Raw ingestion observations are immutable' using errcode = '42501';
end $$;
create trigger ingestion_raw_immutable before update or delete on public.ingestion_raw_observations
for each row execute function public.reject_ingestion_evidence_edit();

alter table public.retailer_ingestion_sources enable row level security;
alter table public.ingestion_raw_observations enable row level security;
alter table public.ingestion_review_queue enable row level security;
alter table public.ingestion_sync_outbox enable row level security;
revoke all on public.retailer_ingestion_sources, public.ingestion_raw_observations,
  public.ingestion_review_queue, public.ingestion_sync_outbox from public, anon, authenticated, koshiyam_scraper;
grant select, insert, update on public.retailer_ingestion_sources to service_role;
grant select, insert on public.ingestion_raw_observations to service_role;
grant select, insert, update on public.ingestion_review_queue to service_role;
grant select, insert on public.ingestion_sync_outbox to service_role;
grant select, insert, update on public.tinyfish_ingestion_batches to service_role;
grant select on public.chains, public.products, public.prices to service_role;
grant usage on schema extensions to service_role;
-- No client RLS policies: ordinary users and the price writer cannot inspect review data.
-- Scraper role continues to use only its legacy KZP-compatible tables.

create function public.pr001_stage_tinyfish_run(
  p_run_id text, p_chain_code text, p_source_url text, p_items jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_count integer;
  v_hash text;
  v_existing_hash text;
  v_item jsonb;
  v_external text;
  v_name text;
  v_price_text text;
  v_price integer;
  v_from date;
  v_to date;
  v_origin text;
  v_enabled boolean;
  v_verified boolean;
  v_reason text;
  v_previous numeric;
  v_samples bigint;
  v_index integer;
  v_quarantined integer := 0;
  v_verdict text;
  v_status text;
begin
  if p_run_id is null or p_run_id !~ '^[a-zA-Z0-9_-]{8,128}$'
    or p_chain_code not in ('kaufland','lidl','billa','metro') then
    raise exception 'invalid_run' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 1000 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_items);
  if p_source_url is null or char_length(p_source_url) > 2048
    or p_source_url !~ '^https://[^[:space:]]+$' then
    raise exception 'invalid_source_url' using errcode = '22023';
  end if;
  select official_origin,crawling_enabled and permission_reviewed_at is not null
    into v_origin,v_enabled
    from public.retailer_ingestion_sources where chain_code = p_chain_code;
  if v_origin is null then raise exception 'unknown_source' using errcode = '22023'; end if;
  v_verified := v_enabled and
    (p_source_url = v_origin or left(p_source_url,char_length(v_origin)+1) = v_origin || '/');
  -- Hash canonical JSONB, not raw request whitespace. Replays with identical content are safe.
  v_hash := encode(extensions.digest(
    pg_catalog.convert_to(p_chain_code || ':' || p_source_url || ':' || p_items::text,'UTF8'),
    'sha256'),'hex');
  insert into public.tinyfish_ingestion_batches
    (run_id,chain_code,status,item_count,payload,payload_sha256,source_url)
  values (p_run_id,p_chain_code,case when v_count=0 then 'empty' else 'pending_review' end,
    v_count,p_items,v_hash,p_source_url)
  on conflict (run_id) do nothing;
  if not found then
    select payload_sha256 into v_existing_hash
      from public.tinyfish_ingestion_batches where run_id=p_run_id;
    if v_existing_hash = v_hash then
      return pg_catalog.jsonb_build_object('run_id',p_run_id,'accepted',v_count,
        'duplicate',true,'state','already_received');
    end if;
    raise exception 'run_id_conflict' using errcode = '23505';
  end if;

  for v_index in 0..v_count-1 loop
    v_item := p_items->v_index;
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'invalid_item' using errcode = '22023';
    end if;
    v_external := btrim(v_item->>'external_code');
    v_name := btrim(v_item->>'name');
    v_price_text := v_item->>'price_cents';
    if v_external is null or char_length(v_external) not between 1 and 128 or
       v_name is null or char_length(v_name) not between 1 and 300 or
       v_price_text is null or v_price_text !~ '^[0-9]{1,8}$' then
      raise exception 'invalid_item' using errcode = '22023';
    end if;
    v_price := v_price_text::integer;
    if v_price not between 5 and 50000 then
      raise exception 'invalid_price' using errcode = '22023';
    end if;

    v_from := null;
    v_to := null;
    if v_item->>'valid_from' is not null then
      if (v_item->>'valid_from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2} then
        raise exception 'invalid_validity' using errcode = '22023';
      end if;
      v_from := (v_item->>'valid_from')::date;
    end if;
    if v_item->>'valid_to' is not null then
      if (v_item->>'valid_to') !~ '^\\d{4}-\\d{2}-\\d{2}$' then
        raise exception 'invalid_validity' using errcode = '22023';
      end if;
      v_to := (v_item->>'valid_to')::date;
    end if;
    v_reason := '';
    if not v_verified then v_reason := 'unreviewed_source'; end if;
    if v_from is null or v_to is null or v_to < v_from or v_to < current_date
      or (v_to - v_from) > 31 then
      v_reason := concat_ws(';',nullif(v_reason,''),'unverified_validity');
    end if;

    -- Price tripwire uses three independent historical observations, never AI estimates.
    select avg(coalesce(pr.promo_price_eur,pr.price_eur)),count(*)
      into v_previous,v_samples
      from public.products p join public.prices pr on pr.product_id=p.id
      where p.chain_code=p_chain_code and p.external_code=v_external
        and pr.observed_at >= now()-interval '30 days'
        and pr.observed_at < now()-interval '36 hours'
        and not pr.quarantined;
    if v_samples >= 3 and v_previous > 0 and (v_price::numeric/100) < v_previous * 0.2 then
      v_reason := concat_ws(';',nullif(v_reason,''),'price_drop_over_80_percent');
    end if;

    v_verdict := case when v_reason='' then 'pending_review' else 'quarantined' end;
    if v_verdict='quarantined' then v_quarantined := v_quarantined+1; end if;
    insert into public.ingestion_raw_observations
      (run_id,ordinal,external_code,product_name,price_cents,valid_from,valid_to,
       source_url,evidence,evidence_sha256)
    values (p_run_id,v_index,v_external,v_name,v_price,v_from,v_to,p_source_url,
      coalesce(v_item->'raw_item',v_item),
      encode(extensions.digest(pg_catalog.convert_to(v_item::text,'UTF8'),'sha256'),'hex'));
    insert into public.ingestion_review_queue(run_id,ordinal,verdict,reason)
      values (p_run_id,v_index,v_verdict,v_reason);
  end loop;
  v_status := case when v_count=0 then 'empty'
    when v_quarantined=v_count then 'rejected' else 'pending_review' end;
  update public.tinyfish_ingestion_batches
    set status=v_status,quarantined_count=v_quarantined where run_id=p_run_id;
  return pg_catalog.jsonb_build_object('run_id',p_run_id,'accepted',v_count,
    'quarantined',v_quarantined,'duplicate',false,'state',v_status);
end $$;
revoke execute on function public.pr001_stage_tinyfish_run(text,text,text,jsonb)
  from public,anon,authenticated,koshiyam_scraper;
grant execute on function public.pr001_stage_tinyfish_run(text,text,text,jsonb) to service_role;

comment on table public.ingestion_raw_observations is
  'Immutable source observations. No inferred allergen is considered verified; price publication requires separate review.';
comment on table public.ingestion_review_queue is
  'AI-extracted prices awaiting human verification; no automatic promotion to trusted products/prices.';
 then
        raise exception 'invalid_validity' using errcode = '22023';
      end if;
      v_from := (v_item->>'valid_from')::date;
    end if;
    if v_item->>'valid_to' is not null then
      if (v_item->>'valid_to') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2} then
        raise exception 'invalid_validity' using errcode = '22023';
      end if;
      v_to := (v_item->>'valid_to')::date;
    end if;
    v_reason := '';
    if not v_verified then v_reason := 'unreviewed_source'; end if;
    if v_from is null or v_to is null or v_to < v_from or v_to < current_date
      or (v_to - v_from) > 31 then
      v_reason := concat_ws(';',nullif(v_reason,''),'unverified_validity');
    end if;

    -- Price tripwire uses three independent historical observations, never AI estimates.
    select avg(coalesce(pr.promo_price_eur,pr.price_eur)),count(*)
      into v_previous,v_samples
      from public.products p join public.prices pr on pr.product_id=p.id
      where p.chain_code=p_chain_code and p.external_code=v_external
        and pr.observed_at >= now()-interval '30 days'
        and pr.observed_at < now()-interval '36 hours'
        and not pr.quarantined;
    if v_samples >= 3 and v_previous > 0 and (v_price::numeric/100) < v_previous * 0.2 then
      v_reason := concat_ws(';',nullif(v_reason,''),'price_drop_over_80_percent');
    end if;

    v_verdict := case when v_reason='' then 'pending_review' else 'quarantined' end;
    if v_verdict='quarantined' then v_quarantined := v_quarantined+1; end if;
    insert into public.ingestion_raw_observations
      (run_id,ordinal,external_code,product_name,price_cents,valid_from,valid_to,
       source_url,evidence,evidence_sha256)
    values (p_run_id,v_index,v_external,v_name,v_price,v_from,v_to,p_source_url,
      coalesce(v_item->'raw_item',v_item),
      encode(extensions.digest(pg_catalog.convert_to(v_item::text,'UTF8'),'sha256'),'hex'));
    insert into public.ingestion_review_queue(run_id,ordinal,verdict,reason)
      values (p_run_id,v_index,v_verdict,v_reason);
  end loop;
  v_status := case when v_count=0 then 'empty'
    when v_quarantined=v_count then 'rejected' else 'pending_review' end;
  update public.tinyfish_ingestion_batches
    set status=v_status,quarantined_count=v_quarantined where run_id=p_run_id;
  return pg_catalog.jsonb_build_object('run_id',p_run_id,'accepted',v_count,
    'quarantined',v_quarantined,'duplicate',false,'state',v_status);
end $$;
revoke execute on function public.pr001_stage_tinyfish_run(text,text,text,jsonb)
  from public,anon,authenticated,koshiyam_scraper;
grant execute on function public.pr001_stage_tinyfish_run(text,text,text,jsonb) to service_role;

comment on table public.ingestion_raw_observations is
  'Immutable source observations. No inferred allergen is considered verified; price publication requires separate review.';
comment on table public.ingestion_review_queue is
  'AI-extracted prices awaiting human verification; no automatic promotion to trusted products/prices.';
 then
        raise exception 'invalid_validity' using errcode = '22023';
      end if;
      v_to := (v_item->>'valid_to')::date;
    end if;
    v_reason := '';
    if not v_verified then v_reason := 'unreviewed_source'; end if;
    if v_from is null or v_to is null or v_to < v_from or v_to < current_date
      or (v_to - v_from) > 31 then
      v_reason := concat_ws(';',nullif(v_reason,''),'unverified_validity');
    end if;

    -- Price tripwire uses three independent historical observations, never AI estimates.
    select avg(coalesce(pr.promo_price_eur,pr.price_eur)),count(*)
      into v_previous,v_samples
      from public.products p join public.prices pr on pr.product_id=p.id
      where p.chain_code=p_chain_code and p.external_code=v_external
        and pr.observed_at >= now()-interval '30 days'
        and pr.observed_at < now()-interval '36 hours'
        and not pr.quarantined;
    if v_samples >= 3 and v_previous > 0 and (v_price::numeric/100) < v_previous * 0.2 then
      v_reason := concat_ws(';',nullif(v_reason,''),'price_drop_over_80_percent');
    end if;

    v_verdict := case when v_reason='' then 'pending_review' else 'quarantined' end;
    if v_verdict='quarantined' then v_quarantined := v_quarantined+1; end if;
    insert into public.ingestion_raw_observations
      (run_id,ordinal,external_code,product_name,price_cents,valid_from,valid_to,
       source_url,evidence,evidence_sha256)
    values (p_run_id,v_index,v_external,v_name,v_price,v_from,v_to,p_source_url,
      coalesce(v_item->'raw_item',v_item),
      encode(extensions.digest(pg_catalog.convert_to(v_item::text,'UTF8'),'sha256'),'hex'));
    insert into public.ingestion_review_queue(run_id,ordinal,verdict,reason)
      values (p_run_id,v_index,v_verdict,v_reason);
  end loop;
  v_status := case when v_count=0 then 'empty'
    when v_quarantined=v_count then 'rejected' else 'pending_review' end;
  update public.tinyfish_ingestion_batches
    set status=v_status,quarantined_count=v_quarantined where run_id=p_run_id;
  return pg_catalog.jsonb_build_object('run_id',p_run_id,'accepted',v_count,
    'quarantined',v_quarantined,'duplicate',false,'state',v_status);
end $$;
revoke execute on function public.pr001_stage_tinyfish_run(text,text,text,jsonb)
  from public,anon,authenticated,koshiyam_scraper;
grant execute on function public.pr001_stage_tinyfish_run(text,text,text,jsonb) to service_role;

comment on table public.ingestion_raw_observations is
  'Immutable source observations. No inferred allergen is considered verified; price publication requires separate review.';
comment on table public.ingestion_review_queue is
  'AI-extracted prices awaiting human verification; no automatic promotion to trusted products/prices.';

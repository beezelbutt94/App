-- PR-001: additive, fail-closed TinyFish ingestion audit and quarantine.
-- No automated writes to canonical products, prices, allergens, or mobile sync.
-- Existing run ids, product ids, prices and historical rows are preserved.

create table public.tinyfish_ingestion_raw_captures (
  run_id text primary key references public.tinyfish_ingestion_batches(run_id) on delete restrict,
  source_url text,
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  original_body text not null check (octet_length(original_body) between 2 and 256000),
  received_at timestamptz not null default now(),
  constraint source_https check (source_url is null or
    (source_url ~ '^https://[^[:space:]@/]+(/[^[:space:]]*)?$' and char_length(source_url)<=2048))
);

create table public.tinyfish_ingestion_candidates (
  id bigint generated always as identity primary key,
  run_id text not null references public.tinyfish_ingestion_batches(run_id) on delete restrict,
  chain_code text not null references public.chains(code),
  external_code text not null check (char_length(external_code) between 1 and 128),
  raw_name text not null check (char_length(raw_name) between 1 and 300),
  matched_product_id uuid references public.products(id),
  price_eur numeric(12,2) not null check (price_eur between 0.05 and 500),
  promo_price_eur numeric(12,2) check (promo_price_eur between 0.05 and 500),
  valid_from date,
  valid_to date,
  status text not null check (status in ('pending_review','quarantined','rejected')),
  quarantine_reason text,
  allergen_evidence_status text not null default 'unverified' check (allergen_evidence_status='unverified'),
  received_at timestamptz not null default now(),
  unique(run_id,external_code)
  -- Invalid/reversed/expired windows are quarantined, not rejected by a table constraint.
);
create index tinyfish_candidates_review on public.tinyfish_ingestion_candidates(status,received_at desc);
create index tinyfish_candidates_by_product on public.tinyfish_ingestion_candidates(matched_product_id,received_at desc);

create table public.tinyfish_ingestion_audit (
  id bigint generated always as identity primary key,
  run_id text not null references public.tinyfish_ingestion_batches(run_id) on delete restrict,
  action text not null check (action in ('staged','duplicate','quarantined','rejected','reviewed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index tinyfish_audit_run on public.tinyfish_ingestion_audit(run_id,created_at);

alter table public.tinyfish_ingestion_raw_captures enable row level security;
alter table public.tinyfish_ingestion_candidates enable row level security;
alter table public.tinyfish_ingestion_audit enable row level security;
revoke all on public.tinyfish_ingestion_raw_captures,public.tinyfish_ingestion_candidates,public.tinyfish_ingestion_audit
  from public,anon,authenticated;
grant select,insert on public.tinyfish_ingestion_raw_captures to service_role;
grant select,insert,update on public.tinyfish_ingestion_candidates to service_role;
grant select,insert on public.tinyfish_ingestion_audit to service_role;
grant select,insert on public.tinyfish_ingestion_batches to service_role;
-- Local CI auth stub and production RPC both need read-only catalog reference grants.
grant select on public.products,public.prices,public.chains to service_role;
grant usage,select on sequence public.tinyfish_ingestion_candidates_id_seq to service_role;
grant usage,select on sequence public.tinyfish_ingestion_audit_id_seq to service_role;

-- Captured evidence and audit records are append-only even for elevated DB roles.
create function public.tinyfish_forbid_evidence_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
 raise exception 'Immutable ingestion evidence cannot be changed' using errcode='55000';
end $$;
revoke execute on function public.tinyfish_forbid_evidence_mutation() from public,anon,authenticated;
create trigger tinyfish_capture_immutable before update or delete on public.tinyfish_ingestion_raw_captures
 for each row execute function public.tinyfish_forbid_evidence_mutation();
create trigger tinyfish_audit_immutable before update or delete on public.tinyfish_ingestion_audit
 for each row execute function public.tinyfish_forbid_evidence_mutation();

-- An atomic, idempotent boundary. Invokable ONLY with the Supabase service role.
-- Even a candidate that passes all checks is NOT a canonical price or an allergen-safe product.
create function public.stage_tinyfish_run(
  p_run_id text,p_chain_code text,p_source_url text,p_original_body text,p_payload_sha256 text
) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  data jsonb;
  item jsonb;
  existing_hash text;
  code text;
  label text;
  amount numeric;
  promo numeric;
  start_on date;
  end_on date;
  mapped uuid;
  ref_amount numeric;
  effective_amount numeric;
  issue text;
  expected_host text;
  provided_host text;
  total int:=0;
  quarantined int:=0;
  status text;
begin
  if current_user <> 'service_role' then
    raise exception 'Restricted ingestion role' using errcode='42501';
  end if;
  if p_run_id is null or p_run_id !~ '^[A-Za-z0-9_-]{8,128}$' or
     p_chain_code is null or p_chain_code !~ '^[a-z0-9_-]{2,40}$' or
     p_original_body is null or octet_length(p_original_body) not between 2 and 256000 or
     p_payload_sha256 is null or p_payload_sha256 !~ '^[a-f0-9]{64}$' or
     p_payload_sha256 <> encode(pg_catalog.sha256(pg_catalog.convert_to(p_original_body,'UTF8')),'hex') or
     (p_source_url is not null and
      (char_length(p_source_url)>2048 or p_source_url !~ '^https://[^[:space:]@/]+(/[^[:space:]]*)?$')) then
    raise exception 'Invalid ingestion envelope' using errcode='22023';
  end if;

  data:=p_original_body::jsonb;
  if jsonb_typeof(data)<>'object' or data->>'status'<>'COMPLETED' or
     data->>'run_id' is distinct from p_run_id or data->>'chain_code' is distinct from p_chain_code or
     jsonb_typeof(data->'items')<>'array' or jsonb_array_length(data->'items')>1000 then
    raise exception 'Invalid completed run' using errcode='22023';
  end if;

  -- Serialize concurrent replays of this run id; identical retries are no-ops.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_run_id),911001);
  select payload_sha256 into existing_hash from public.tinyfish_ingestion_raw_captures where run_id=p_run_id;
  if found then
    if existing_hash<>p_payload_sha256 then
      raise exception 'Run id reused with different source bytes' using errcode='23505';
    end if;
    return jsonb_build_object('state','duplicate','run_id',p_run_id);
  end if;
  if exists(select 1 from public.tinyfish_ingestion_batches where run_id=p_run_id) then
    raise exception 'Run id belongs to a legacy ingestion batch' using errcode='23505';
  end if;

  -- Only a source host matching the known retailer may enter human review.
  select regexp_replace(split_part(split_part(c.website,'://',2),'/',1),'^www[.]','')
    into expected_host from public.chains c where c.code=p_chain_code;
  provided_host:=case when p_source_url is not null
    then regexp_replace(split_part(split_part(p_source_url,'://',2),'/',1),'^www[.]','')
    else null end;

  select case when jsonb_array_length(data->'items')=0 then 'empty' else 'pending_review' end into status;
  insert into public.tinyfish_ingestion_batches(run_id,chain_code,status,item_count,payload)
    values(p_run_id,p_chain_code,status,jsonb_array_length(data->'items'),data->'items');
  insert into public.tinyfish_ingestion_raw_captures(run_id,source_url,payload_sha256,original_body)
    values(p_run_id,p_source_url,p_payload_sha256,p_original_body);

  for item in select value from pg_catalog.jsonb_array_elements(data->'items') loop
    if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'price_eur')<>'number' then
      raise exception 'Invalid product or numeric price' using errcode='22023';
    end if;
    code:=btrim(item->>'external_code');
    label:=btrim(item->>'name');
    if code is null or char_length(code) not between 1 and 128 or
       label is null or char_length(label) not between 1 and 300 then
      raise exception 'Invalid product identifier or label' using errcode='22023';
    end if;
    amount:=(item->>'price_eur')::numeric;
    if amount is null or amount::text in ('NaN','Infinity','-Infinity') or
       amount not between 0.05 and 500 or amount<>round(amount,2) then
      raise exception 'Invalid or fractional-cent price' using errcode='22023';
    end if;
    promo:=null;
    if item ? 'promo_price_eur' and item->'promo_price_eur'<>'null'::jsonb then
      if jsonb_typeof(item->'promo_price_eur')<>'number' then
        raise exception 'Invalid promotion price type' using errcode='22023';
      end if;
      promo:=(item->>'promo_price_eur')::numeric;
      if promo is null or promo not between 0.05 and 500 or promo<>round(promo,2) or promo>amount then
        raise exception 'Invalid promotion price' using errcode='22023';
      end if;
    end if;

    start_on:=null; end_on:=null;
    if item->>'valid_from' is not null then
      if item->>'valid_from' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Invalid start date' using errcode='22023';
      end if;
      start_on:=(item->>'valid_from')::date;
    end if;
    if item->>'valid_to' is not null then
      if item->>'valid_to' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Invalid end date' using errcode='22023';
      end if;
      end_on:=(item->>'valid_to')::date;
    end if;

    select id into mapped from public.products where chain_code=p_chain_code and external_code=code;
    ref_amount:=null;
    if mapped is not null then
      select coalesce(p.promo_price_eur,p.price_eur) into ref_amount
      from public.prices p where p.product_id=mapped and not p.quarantined
        and p.observed_at>=now()-interval '30 days' and p.price_eur>0
      order by p.observed_at desc,p.id desc limit 1;
    end if;
    effective_amount:=coalesce(promo,amount);
    issue:=case
      when p_source_url is null then 'missing_source_evidence'
      when expected_host is null or provided_host<>expected_host then 'source_domain_mismatch'
      when start_on is null or end_on is null then 'missing_promotion_window'
      when end_on<start_on or end_on<current_date or end_on-start_on>31 then 'invalid_promotion_window'
      when mapped is null then 'unmatched_product'
      when ref_amount>0 and effective_amount<ref_amount*0.20 then 'price_drop_over_80_percent'
      else null end;
    insert into public.tinyfish_ingestion_candidates(
      run_id,chain_code,external_code,raw_name,matched_product_id,price_eur,promo_price_eur,
      valid_from,valid_to,status,quarantine_reason)
    values(p_run_id,p_chain_code,code,label,mapped,amount,promo,start_on,end_on,
      case when issue is null then 'pending_review' else 'quarantined' end,issue);
    total:=total+1;
    if issue is not null then quarantined:=quarantined+1; end if;
  end loop;
  insert into public.tinyfish_ingestion_audit(run_id,action,details) values(
    p_run_id,'staged',jsonb_build_object('candidates',total,'quarantined',quarantined,
    'source_provided',p_source_url is not null,'published_to_catalog',false));
  return jsonb_build_object('state',status,'run_id',p_run_id,'accepted',total,
    'quarantined',quarantined,'published_to_catalog',false);
end $$;

revoke execute on function public.stage_tinyfish_run(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.stage_tinyfish_run(text,text,text,text,text) to service_role;
comment on function public.stage_tinyfish_run(text,text,text,text,text) is
 'Atomic PR-001 raw capture and quarantined candidates; never directly publishes catalog or allergen claims.';

-- FinOps: only cheap source-validator checks run on Vercel; paid capture is queued.
-- Deployment is OPT-IN (zero enabled sources by default) and does not publish prices.
-- Existing public.promotion_parse_cache retains the sole parse memoization store.

create table public.promo_delta_sources (
  source_id text primary key check (source_id ~ '^[a-z][a-z0-9_-]{1,48}$'),
  chain_code text not null references public.chains(code),
  source_url text not null check (
    source_url ~ '^https://[^[:space:]@/]+(/[^[:space:]]*)?$' and
    char_length(source_url) <= 2048
  ),
  enabled boolean not null default false,
  etag text check (etag is null or char_length(etag)<=250),
  last_modified text check (last_modified is null or char_length(last_modified)<=250),
  last_checked_at timestamptz,
  last_enqueued_at timestamptz,
  last_outcome text check (last_outcome is null or
    last_outcome in ('initial','changed','unchanged','unknown','error')),
  last_http_status integer,
  created_at timestamptz not null default now(),
  unique (chain_code, source_url)
);
comment on table public.promo_delta_sources is
  'Operator-approved public retailer sources. All sources disabled until URL, robots and terms verified.';

create table public.promo_capture_jobs (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.promo_delta_sources(source_id) on delete restrict,
  observation_key text not null check (observation_key ~ '^[a-f0-9]{64}$'),
  reason text not null check (reason in ('changed','initial','weekly_reconciliation')),
  source_etag text,
  source_last_modified text,
  status text not null default 'queued' check (status in
    ('queued','submitted','raw_ready','pending_review','completed','failed')),
  provider_job_id text,
  error_code text,
  enqueued_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_id, observation_key)
);
create index promo_capture_pending on public.promo_capture_jobs(status,enqueued_at);

alter table public.promo_delta_sources enable row level security;
alter table public.promo_capture_jobs enable row level security;
revoke all on public.promo_delta_sources, public.promo_capture_jobs
  from public, anon, authenticated;
grant select,insert,update on public.promo_delta_sources,public.promo_capture_jobs to service_role;

-- The separately scoped Python parser can reuse parse shapes without a service-role
-- credential. It cannot grant itself additional access to user/account tables.
grant select,insert,update on public.promotion_parse_cache to koshiyam_scraper;

-- Nothing grants a model or its outputs authority to update canonical prices.
-- There are intentionally NO trigger / Firecrawl keys / active sources in this migration.

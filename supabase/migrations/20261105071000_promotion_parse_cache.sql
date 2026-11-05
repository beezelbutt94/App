-- Parse-only memoization; no price publication, no allergen verification.
-- Identical strings scoped by chain, source and parser revision are billed once
-- ONLY when an independent, robots-compliant extractor runs before the paid agent.
create table public.promotion_parse_cache (
 digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
 retailer text not null references public.chains(code),
 source_url text not null check (source_url ~ '^https://[^[:space:]@/]+(/[^[:space:]]*)?$'),
 parser_version text not null,
 language text not null check (language in ('bg','en')),
 raw_text text not null check (octet_length(raw_text) between 1 and 32768),
 parsed_shape jsonb not null check(jsonb_typeof(parsed_shape)='object'),
 first_seen_at timestamptz not null default now(),
 last_seen_at timestamptz not null default now(),
 reuse_count bigint not null default 0 check (reuse_count>=0),
 constraint parse_cache_shape_cap check (octet_length(parsed_shape::text)<=65536)
);
create index promotion_parse_cache_retailer_idx on public.promotion_parse_cache(retailer,first_seen_at desc);
alter table public.promotion_parse_cache enable row level security;
revoke all on public.promotion_parse_cache from public,anon,authenticated;
grant select,insert,update on public.promotion_parse_cache to service_role;
comment on table public.promotion_parse_cache is
 'Only source-content parse memoization. Must revalidate current offers and expiry. Never use as canonical price source.';

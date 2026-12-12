-- Recovered from production's migration ledger (version 20261105043718, read on 12 December 2026): production ran
-- the statements below on 5 November; this file had been missing from the repository, so a clean replay differed.
-- Regional reference prices are explicitly non-store estimates and never populate canonical prices.
-- foodprice.bg history ends in Nov 2025. Historical rows may be kept for audit but
-- may NOT be used for current planning after the freshness window.
create table public.regional_reference_prices (
  id bigint generated always as identity primary key,
  ingredient_id text not null references public.ingredients(id) on delete restrict,
  region_name text not null check (char_length(region_name) between 2 and 100),
  city_name text not null check (char_length(city_name) between 2 and 100),
  price_eur_per_unit numeric(12,4) not null check (price_eur_per_unit > 0 and price_eur_per_unit <= 10000),
  observed_on date not null check (observed_on >= date '2020-01-01'),
  source text not null check (source in ('foodprice_bg', 'kolkostruva_bg', 'dksbt_bg')),
  source_url text not null check (source_url ~ '^https://[^[:space:]@/]+(/[^[:space:]]*)?$'),
  source_unit text not null check (source_unit in ('kg','l','pc')),
  sample_count integer not null check (sample_count >= 1),
  verified boolean not null default false,
  recorded_at timestamptz not null default now(),
  unique (ingredient_id, city_name, observed_on, source)
);
create index regional_reference_lookup_idx on public.regional_reference_prices
  (city_name, ingredient_id, observed_on desc) where verified = true;
alter table public.regional_reference_prices enable row level security;
revoke all on public.regional_reference_prices from public, anon, authenticated;
grant select,insert,update on public.regional_reference_prices to service_role;
grant usage,select on sequence public.regional_reference_prices_id_seq to service_role;
comment on table public.regional_reference_prices is
  'Verified historical and recent regional reference observations, not retailer prices. Use only recent rows for estimated budget fallback.';

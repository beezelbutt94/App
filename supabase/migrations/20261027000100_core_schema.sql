-- КоШиЯм core schema: users, preferences, catalog (chains/stores/ingredients/products/prices),
-- menus, grocery lists, subscriptions and Stripe webhook idempotency.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.diet_type as enum (
  'omnivore', 'vegetarian', 'vegan', 'pescatarian', 'keto', 'low_carb', 'halal', 'gluten_free'
);
create type public.perishability as enum ('high', 'medium', 'stable');
create type public.price_source as enum ('kzp_open_data', 'scraper', 'baseline');
create type public.subscription_plan as enum ('weekly', 'monthly', 'yearly');
create type public.menu_status as enum ('generating', 'ready', 'failed', 'archived');
create type public.app_locale as enum ('bg', 'en');

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  locale public.app_locale not null default 'bg',
  free_plans_used int not null default 0 check (free_plans_used >= 0),
  stripe_customer_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- EU Regulation 1169/2011 Annex II: the 14 mandatory allergens.
create table public.allergens (
  code text primary key,
  name_en text not null,
  name_bg text not null
);

create table public.preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  diet public.diet_type not null default 'omnivore',
  budget_eur numeric(10, 2) not null check (budget_eur > 0),
  timeframe_days int not null default 7 check (timeframe_days between 1 and 31),
  calorie_target_per_adult int check (calorie_target_per_adult between 1000 and 5000),
  household_adults int not null default 1 check (household_adults between 1 and 12),
  household_children int not null default 0 check (household_children between 0 and 12),
  children_ages int[] not null default '{}',
  allergies text[] not null default '{}',          -- allergen codes, see public.allergens
  excluded_ingredients text[] not null default '{}', -- free-text dislikes, matched by name
  meals_per_day int not null default 3 check (meals_per_day between 1 and 5),
  avoid_low_quality boolean not null default true,
  allow_from_scratch boolean not null default true,  -- e.g. bake bread from flour + yeast
  home_lat double precision check (home_lat between -90 and 90),
  home_lng double precision check (home_lng between -180 and 180),
  preferred_store_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- Evidence of which legal document versions a user accepted (GDPR art. 7(1)).
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  document text not null check (document in ('terms', 'privacy', 'eula', 'refund', 'marketing')),
  version text not null,
  accepted boolean not null default true,
  locale public.app_locale not null,
  created_at timestamptz not null default now()
);
create index consents_user_idx on public.consents (user_id, document, created_at desc);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table public.chains (
  code text primary key,                -- 'lidl' | 'kaufland' | 'billa' | 'metro'
  name text not null,
  kzp_file_prefix text,                 -- prefix of the retailer's CSV inside the KZP daily ZIP
  website text
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  chain_code text not null references public.chains (code),
  external_id text not null,            -- the retailer's own store number / KZP "Търговски обект"
  name text not null,
  address text,
  city text,
  ekatte text,                          -- Bulgarian settlement code (KZP "Населено място")
  lat double precision,
  lng double precision,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (chain_code, external_id)
);
create index stores_geo_idx on public.stores (lat, lng) where is_active;
create index stores_city_idx on public.stores (ekatte);

-- Universal ingredient dictionary. All prices are normalised to price per base unit.
create table public.ingredients (
  id text primary key,                  -- stable slug, e.g. 'pork_mince'
  name_en text not null,
  name_bg text not null,
  category text not null,               -- meat, fish, dairy, eggs, bakery, produce, grains, ...
  base_unit text not null check (base_unit in ('kg', 'l', 'pc')),
  perishability public.perishability not null,
  shelf_life_days int not null check (shelf_life_days > 0),
  allergens text[] not null default '{}',
  is_animal boolean not null default false,
  is_meat boolean not null default false,
  is_fish boolean not null default false,
  is_pork boolean not null default false,
  kcal_per_base_unit numeric(10, 1),    -- kcal per kg / l / piece
  protein_g_per_base_unit numeric(10, 1),
  carbs_g_per_base_unit numeric(10, 1),
  fat_g_per_base_unit numeric(10, 1)
);

create table public.ingredient_aliases (
  id bigint generated always as identity primary key,
  ingredient_id text not null references public.ingredients (id) on delete cascade,
  alias text not null,                  -- lowercase, any language
  unique (ingredient_id, alias)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  chain_code text not null references public.chains (code),
  external_code text not null,          -- retailer product code (KZP "Код на продукта") or slug
  raw_name text not null,
  brand text,
  ingredient_id text references public.ingredients (id),
  pack_size numeric(12, 4),             -- quantity in base units of the ingredient (kg / l / pc)
  pack_unit text check (pack_unit in ('kg', 'l', 'pc')),
  quality_score smallint check (quality_score between 0 and 100),
  is_low_quality boolean not null default false,
  low_quality_reason text,
  normalized_by text check (normalized_by in ('rules', 'ai', 'manual')),
  normalized_at timestamptz,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (chain_code, external_code)
);
create index products_ingredient_idx on public.products (ingredient_id) where ingredient_id is not null;
create index products_unmapped_idx on public.products (chain_code) where ingredient_id is null;

create table public.prices (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products (id) on delete cascade,
  store_id uuid references public.stores (id) on delete cascade, -- null = valid chain-wide
  price_eur numeric(10, 2) not null check (price_eur >= 0),
  promo_price_eur numeric(10, 2) check (promo_price_eur >= 0),
  valid_from date not null,
  valid_to date,
  source public.price_source not null,
  observed_at timestamptz not null default now()
);
create unique index prices_unique_observation
  on public.prices (product_id, coalesce(store_id, '00000000-0000-0000-0000-000000000000'::uuid), valid_from, source);
create index prices_lookup_idx on public.prices (store_id, valid_from desc);
create index prices_product_idx on public.prices (product_id, valid_from desc);

-- Fallback price table used when a scraper is broken or stale.
create table public.baseline_prices (
  ingredient_id text not null references public.ingredients (id) on delete cascade,
  chain_code text not null references public.chains (code),
  avg_price_per_unit numeric(10, 4) not null,
  min_price_per_unit numeric(10, 4) not null,
  sample_size int not null,
  window_days int not null,
  refreshed_at timestamptz not null default now(),
  primary key (ingredient_id, chain_code)
);

create table public.scraper_runs (
  id bigint generated always as identity primary key,
  source text not null,                 -- 'kzp', 'kaufland', 'billa', ...
  chain_code text references public.chains (code),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'degraded', 'failed')),
  rows_ingested int not null default 0,
  error text
);
create index scraper_runs_recent_idx on public.scraper_runs (chain_code, started_at desc);

-- ---------------------------------------------------------------------------
-- Menus and grocery lists
-- ---------------------------------------------------------------------------
create table public.menus (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.menu_status not null default 'generating',
  start_date date not null,
  days int not null check (days between 1 and 31),
  budget_eur numeric(10, 2) not null,
  total_cost_eur numeric(10, 2),
  regular_cost_eur numeric(10, 2),      -- what the same basket costs without promotions
  savings_eur numeric(10, 2),
  store_ids uuid[] not null default '{}',
  household_portions numeric(6, 2) not null,
  plan jsonb,                           -- days -> meals -> recipe steps & ingredient quantities
  cost_breakdown jsonb,                 -- the transparent "how the maths works" section
  price_data_stale boolean not null default false,
  safety_check_passed boolean not null default false,
  generation_attempts int not null default 0,
  error text,
  locale public.app_locale not null default 'bg',
  created_at timestamptz not null default now()
);
create index menus_user_idx on public.menus (user_id, created_at desc);

create table public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null references public.menus (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  ingredient_id text not null references public.ingredients (id),
  product_id uuid references public.products (id) on delete set null,
  store_id uuid references public.stores (id) on delete set null,
  display_name text not null,
  trip int not null default 0 check (trip >= 0),  -- plans longer than a week are split into weekly shops
  shop_on date not null,
  packs int not null check (packs > 0),
  quantity_needed numeric(12, 4) not null,
  unit text not null,
  unit_price_eur numeric(10, 2) not null,
  cost_eur numeric(10, 2) not null,
  regular_cost_eur numeric(10, 2) not null,
  is_promo boolean not null default false,
  risk public.perishability not null,
  cook_by date,
  category text not null,
  checked boolean not null default false,
  price_source public.price_source not null
);
create index grocery_items_menu_idx on public.grocery_items (menu_id);

-- ---------------------------------------------------------------------------
-- Billing
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  stripe_subscription_id text not null unique,
  stripe_customer_id text not null,
  plan public.subscription_plan not null,
  status text not null,                 -- mirrors Stripe: active, trialing, past_due, canceled, ...
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  latest_invoice_id text,
  latest_paid_at timestamptz,           -- start of the 48 h cancellation-with-refund window
  refunded_at timestamptz,
  stripe_updated_at timestamptz not null, -- Stripe object timestamp; older events never overwrite newer
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscriptions_user_idx on public.subscriptions (user_id);

-- Every Stripe event id is recorded once; a replayed delivery is acknowledged without side effects.
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger preferences_touch before update on public.preferences
  for each row execute function public.touch_updated_at();
create trigger stores_touch before update on public.stores
  for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();

-- Create a profile row whenever someone signs up (email or Google).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name, locale)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    case when new.raw_user_meta_data ->> 'locale' = 'en' then 'en'::public.app_locale else 'bg'::public.app_locale end
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.has_active_subscription(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = uid
      and s.status in ('active', 'trialing')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

-- Great-circle distance in km.
create or replace function public.haversine_km(lat1 double precision, lng1 double precision,
                                               lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = public as $$
  select 2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

create or replace function public.nearest_stores(p_lat double precision, p_lng double precision,
                                                 p_chains text[] default null, p_limit int default 20)
returns table (id uuid, chain_code text, name text, address text, city text,
               lat double precision, lng double precision, distance_km double precision)
language sql stable set search_path = public as $$
  select s.id, s.chain_code, s.name, s.address, s.city, s.lat, s.lng,
         public.haversine_km(p_lat, p_lng, s.lat, s.lng) as distance_km
  from public.stores s
  where s.is_active and s.lat is not null and s.lng is not null
    and (p_chains is null or s.chain_code = any (p_chains))
  order by distance_km
  limit least(greatest(p_limit, 1), 100);
$$;

-- Latest effective price per product for a set of stores, falling back to chain-wide prices.
create or replace function public.current_offers(p_store_ids uuid[], p_on date default current_date)
returns table (product_id uuid, store_id uuid, chain_code text, ingredient_id text, raw_name text,
               pack_size numeric, pack_unit text, is_low_quality boolean, quality_score smallint,
               price_eur numeric, promo_price_eur numeric, valid_to date, source public.price_source,
               observed_at timestamptz)
language sql stable set search_path = public as $$
  with target_stores as (
    select s.id, s.chain_code from public.stores s where s.id = any (p_store_ids)
  ),
  candidates as (
    select pr.product_id, ts.id as store_id, p.chain_code, p.ingredient_id, p.raw_name, p.pack_size,
           p.pack_unit, p.is_low_quality, p.quality_score, pr.price_eur, pr.promo_price_eur,
           pr.valid_to, pr.source, pr.observed_at,
           row_number() over (
             partition by pr.product_id, ts.id
             order by (pr.store_id is not null) desc, pr.valid_from desc, pr.observed_at desc
           ) as rn
    from target_stores ts
    join public.products p on p.chain_code = ts.chain_code and p.ingredient_id is not null
    join public.prices pr on pr.product_id = p.id
      and (pr.store_id = ts.id or pr.store_id is null)
      and pr.valid_from <= p_on
      and (pr.valid_to is null or pr.valid_to >= p_on)
      and pr.valid_from >= p_on - 14
  )
  select product_id, store_id, chain_code, ingredient_id, raw_name, pack_size, pack_unit,
         is_low_quality, quality_score, price_eur, promo_price_eur, valid_to, source, observed_at
  from candidates where rn = 1;
$$;

-- Rebuild the fallback price table from the last N days of observed prices.
create or replace function public.refresh_baseline_prices(p_window_days int default 30) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  insert into public.baseline_prices (ingredient_id, chain_code, avg_price_per_unit, min_price_per_unit,
                                      sample_size, window_days, refreshed_at)
  select p.ingredient_id, p.chain_code,
         avg(pr.price_eur / p.pack_size), min(coalesce(pr.promo_price_eur, pr.price_eur) / p.pack_size),
         count(*), p_window_days, now()
  from public.prices pr
  join public.products p on p.id = pr.product_id
  where p.ingredient_id is not null and p.pack_size > 0 and not p.is_low_quality
    and pr.source <> 'baseline'
    and pr.valid_from >= current_date - p_window_days
  group by p.ingredient_id, p.chain_code
  on conflict (ingredient_id, chain_code) do update
    set avg_price_per_unit = excluded.avg_price_per_unit,
        min_price_per_unit = excluded.min_price_per_unit,
        sample_size = excluded.sample_size,
        window_days = excluded.window_days,
        refreshed_at = excluded.refreshed_at;
  get diagnostics n = row_count;
  return n;
end $$;

-- Whether a chain's data is fresh enough to trust (last successful run within N hours).
create or replace function public.chain_data_fresh(p_chain text, p_max_age_hours int default 48) returns boolean
language sql stable set search_path = public as $$
  select exists (
    select 1 from public.scraper_runs r
    where r.chain_code = p_chain and r.status = 'ok'
      and r.finished_at > now() - make_interval(hours => p_max_age_hours)
  );
$$;

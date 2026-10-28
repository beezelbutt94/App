-- Glitch-price tripwire. A broken page or CSV can turn a 12 € cheese into 0.12 €; the planner would
-- happily build a week around it. After every scraper run, a newly observed price more than 80 % below
-- the product's average of the previous 30 days is quarantined: kept for the record, ignored by the
-- planner and the fallback prices, and listed on the admin dashboard.

alter table public.prices
  add column quarantined boolean not null default false,
  add column quarantine_reason text;

create index prices_quarantined_idx on public.prices (observed_at desc) where quarantined;

create or replace function public.quarantine_glitch_prices(p_max_drop numeric default 0.8, p_window_days int default 30)
returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  -- Price changes are written as new rows, so rows observed in the last 36 hours are this run's changes
  -- and everything older is history.
  with history as (
    select pr.product_id, avg(coalesce(pr.promo_price_eur, pr.price_eur)) as avg_price, count(*) as samples
    from public.prices pr
    where not pr.quarantined
      and pr.observed_at < now() - interval '36 hours'
      and pr.observed_at >= now() - make_interval(days => p_window_days)
    group by pr.product_id
    having count(*) >= 3
  )
  update public.prices pr
     set quarantined = true,
         quarantine_reason = format('%s € is %s %% below the %s-day average of %s € (%s observations)',
                                    coalesce(pr.promo_price_eur, pr.price_eur),
                                    round(100 * (1 - coalesce(pr.promo_price_eur, pr.price_eur) / h.avg_price)),
                                    p_window_days, round(h.avg_price, 2), h.samples)
    from history h
   where h.product_id = pr.product_id
     and not pr.quarantined
     and pr.observed_at >= now() - interval '36 hours'
     and h.avg_price > 0
     and coalesce(pr.promo_price_eur, pr.price_eur) < (1 - p_max_drop) * h.avg_price;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.quarantine_glitch_prices(numeric, int) from public, anon, authenticated;

-- The planner and the fallback table ignore quarantined prices.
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
      and not pr.quarantined
  )
  select product_id, store_id, chain_code, ingredient_id, raw_name, pack_size, pack_unit,
         is_low_quality, quality_score, price_eur, promo_price_eur, valid_to, source, observed_at
  from candidates where rn = 1;
$$;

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
    and not pr.quarantined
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

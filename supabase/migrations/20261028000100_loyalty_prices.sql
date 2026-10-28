-- Loyalty-card prices ("with Kaufland Card"). They are only available to card holders, so menus and totals
-- keep using the price everyone pays; the card price is stored next to it and shown as a badge on the
-- shopping list.

alter table public.prices
  add column loyalty_price_eur numeric(10, 2) check (loyalty_price_eur > 0);

alter table public.grocery_items
  add column loyalty_unit_price_eur numeric(10, 2) check (loyalty_unit_price_eur > 0);

-- The result gains a column, so the function is dropped and created again (same body otherwise).
drop function public.current_offers(uuid[], date);
create function public.current_offers(p_store_ids uuid[], p_on date default current_date)
returns table (product_id uuid, store_id uuid, chain_code text, ingredient_id text, raw_name text,
               pack_size numeric, pack_unit text, is_low_quality boolean, quality_score smallint,
               price_eur numeric, promo_price_eur numeric, valid_to date, source public.price_source,
               observed_at timestamptz, loyalty_price_eur numeric)
language sql stable set search_path = public as $$
  with target_stores as (
    select s.id, s.chain_code from public.stores s where s.id = any (p_store_ids)
  ),
  candidates as (
    select pr.product_id, ts.id as store_id, p.chain_code, p.ingredient_id, p.raw_name, p.pack_size,
           p.pack_unit, p.is_low_quality, p.quality_score, pr.price_eur, pr.promo_price_eur,
           pr.valid_to, pr.source, pr.observed_at, pr.loyalty_price_eur,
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
         is_low_quality, quality_score, price_eur, promo_price_eur, valid_to, source, observed_at,
         loyalty_price_eur
  from candidates where rn = 1;
$$;

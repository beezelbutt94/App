-- Goods sold by weight (counter cheese and meat, bulk, produce per kg): priced per kg/l, and any amount can be
-- bought, so a recipe needing 300 g pays for 300 g instead of a whole kilo. Packed goods stay whole packs.

alter table public.products add column if not exists sold_by_weight boolean not null default false;
alter table public.grocery_items add column if not exists sold_by_weight boolean not null default false;

-- Counter and bulk goods without a size in the name: one kg at the listed (per-kg) price.
update public.products p
set pack_size = 1, pack_unit = 'kg'
from public.ingredients i
where i.id = p.ingredient_id and i.base_unit = 'kg' and p.pack_size is null and p.normalized_by = 'rules'
  and p.raw_name ~* '(насип|свежата витрина|на тегло|на кантар|от витрината|деликатесна витрина)';

-- Same rules as scrapers/koshiyam_scrapers/normalize.py: a per-kg/l price ("на кг", "кг" at the end, a per-kg unit
-- from the retailer, which leaves no number in the name) or counter words; not approximate-weight pieces ("ок. 0,66 кг").
update public.products
set sold_by_weight = true
where pack_unit in ('kg', 'l') and pack_size = 1 and normalized_by = 'rules'
  and raw_name !~* '(около|ок\.|~|прибл)'
  and (raw_name ~* '(на|за|/)\s*(1\s*)?(кг|kg|л)(\s|\.|,|$)'
       or raw_name ~* '(^|[\s,.])(кг|kg)\.?\s*$'
       or raw_name ~* '(насип|свежата витрина|на тегло|на кантар|от витрината|деликатесна витрина)'
       or raw_name !~ '\d');

-- current_offers returns the flag (a new column changes the return type, so the function is recreated).
drop function if exists public.current_offers(uuid[], date);
create function public.current_offers(p_store_ids uuid[], p_on date default current_date)
returns table(product_id uuid, store_id uuid, chain_code text, ingredient_id text, raw_name text, pack_size numeric,
              pack_unit text, is_low_quality boolean, quality_score smallint, price_eur numeric, promo_price_eur numeric,
              valid_to date, source price_source, observed_at timestamptz, loyalty_price_eur numeric, sold_by_weight boolean)
language sql stable
set search_path to 'public'
as $function$
  with target_stores as (
    select s.id, s.chain_code from public.stores s where s.id = any (p_store_ids)
  ),
  candidates as (
    select pr.product_id, ts.id as store_id, p.chain_code, p.ingredient_id, p.raw_name, p.pack_size,
           p.pack_unit, p.is_low_quality, p.quality_score, pr.price_eur, pr.promo_price_eur,
           pr.valid_to, pr.source, pr.observed_at, pr.loyalty_price_eur, p.sold_by_weight,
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
         loyalty_price_eur, sold_by_weight
  from candidates where rn = 1;
$function$;

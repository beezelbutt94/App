-- Weighed goods reach the planner. current_offers keeps its old return type (installed apps and tools still call it);
-- current_offers_v2 adds products.sold_by_weight, so the planner buys exactly the needed weight of per-kg items.
-- Variable-weight items ("~10КГ КАРТОФИ", "около 2 кг") are priced per kg and now count as weighed: the list asks
-- for the weight the week's menu needs, not a number of sacks.

update public.products
set sold_by_weight = true
where pack_unit in ('kg', 'l') and pack_size = 1 and normalized_by = 'rules' and not sold_by_weight
  and raw_name ~* '(около|ок\.|~|прибл)\s*\d+([.,]\d+)?\s*(кг|kg|л|l)';

create or replace function public.current_offers_v2(p_store_ids uuid[], p_on date default current_date)
returns table(product_id uuid, store_id uuid, chain_code text, ingredient_id text, raw_name text, pack_size numeric,
              pack_unit text, is_low_quality boolean, quality_score smallint, price_eur numeric, promo_price_eur numeric,
              valid_to date, source price_source, observed_at timestamptz, loyalty_price_eur numeric, sold_by_weight boolean)
language sql stable
set search_path to 'public'
as $function$
  select o.product_id, o.store_id, o.chain_code, o.ingredient_id, o.raw_name, o.pack_size, o.pack_unit,
         o.is_low_quality, o.quality_score, o.price_eur, o.promo_price_eur, o.valid_to, o.source, o.observed_at,
         o.loyalty_price_eur, coalesce(p.sold_by_weight, false)
  from public.current_offers(p_store_ids, p_on) o
  join public.products p on p.id = o.product_id;
$function$;

revoke all on function public.current_offers_v2(uuid[], date) from public, anon, authenticated;
grant execute on function public.current_offers_v2(uuid[], date) to service_role;

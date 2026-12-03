begin;

-- The installed RPC can expose either 15 or 16 columns. Reuse its exact
-- definition so existing overloads, grants and the sold_by_weight field survive.
do $migration$
declare
  installed text := pg_get_functiondef('public.current_offers(uuid[],date)'::regprocedure);
  old_rule constant text := $old$pr.valid_from >= p_on - 14$old$;
  full_rule constant text := $new$(pr.valid_from >= p_on - 14 or (p.chain_code = 'kaufland' and pr.source = 'scraper' and pr.valid_to is not null))$new$;
begin
  if strpos(installed, full_rule) = 0 then
    if cardinality(string_to_array(installed, old_rule)) <> 2 then
      raise exception 'Unrecognized current_offers date predicate';
    end if;
    execute replace(installed, old_rule, full_rule);
  end if;
end $migration$;

-- Keep the published RPC signature and its existing grants.
-- A successful run only makes a chain fresh while the planner can price a product.
create or replace function public.chain_data_fresh(p_chain text, p_max_age_hours int default 48)
returns boolean language sql stable security invoker set search_path = public as $$
  select exists (
    select from public.scraper_runs r
    where r.chain_code = p_chain and r.status = 'ok'
      and r.finished_at between now() - make_interval(hours => p_max_age_hours) and now()
  ) and exists (
    select from public.products p
    join public.prices pr on pr.product_id = p.id
    cross join (select (now() at time zone 'Europe/Sofia')::date as today) d
    where p.chain_code = p_chain and p.ingredient_id is not null
      and p.pack_size > 0 and p.pack_unit is not null
      and pr.price_eur > 0 and pr.source <> 'baseline' and not pr.quarantined
      and pr.valid_from <= today
      and (pr.valid_from >= today - 14 or (p.chain_code = 'kaufland' and pr.source = 'scraper' and pr.valid_to is not null))
      and (pr.valid_to is null or pr.valid_to >= today)
      and exists (
        select from public.stores s where s.chain_code = p_chain and s.is_active
          and (pr.store_id is null or pr.store_id = s.id)
      )
  );
$$;

commit;

begin;

-- The installed RPC can expose either 15 or 16 columns. Reuse its exact
-- definition so existing overloads, grants and the sold_by_weight field survive.
do $migration$
declare
  installed text := pg_get_functiondef('public.current_offers(uuid[],date)'::regprocedure);
  old_rule constant text := $old$pr.valid_from >= p_on - 14$old$;
  full_rule constant text := $new$(pr.valid_from >= p_on - 14 or (p.chain_code = 'kaufland' and pr.source = 'scraper' and pr.valid_to is not null))$new$;
begin
  if strpos(installed, full_rule) > 0 then
    execute replace(installed, full_rule, old_rule);
  elsif strpos(installed, old_rule) = 0 then
    raise exception 'Unrecognized current_offers date predicate';
  end if;
end $migration$;

create or replace function public.chain_data_fresh(p_chain text, p_max_age_hours int default 48) returns boolean
language sql stable set search_path = public as $$
  select exists (
    select 1 from public.scraper_runs r
    where r.chain_code = p_chain and r.status = 'ok'
      and r.finished_at > now() - make_interval(hours => p_max_age_hours)
  );
$$;

commit;

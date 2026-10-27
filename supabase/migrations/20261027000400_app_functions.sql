-- Server-side helpers used by the backend (service role only).

create or replace function public.increment_free_plans_used(uid uuid) returns void
language sql security definer set search_path = public as $$
  update public.profiles set free_plans_used = free_plans_used + 1 where id = uid;
$$;
revoke execute on function public.increment_free_plans_used(uuid) from public, anon, authenticated;

-- Products the rule-based matcher could not map or size, oldest first, for the AI data structurer.
create or replace function public.products_needing_normalization(p_limit int default 100)
returns table (id uuid, chain_code text, raw_name text, price_eur numeric)
language sql stable security definer set search_path = public as $$
  select p.id, p.chain_code, p.raw_name,
         (select pr.price_eur from public.prices pr where pr.product_id = p.id order by pr.valid_from desc limit 1)
  from public.products p
  where p.normalized_by is distinct from 'manual'
    and (p.normalized_by is null or p.normalized_by = 'rules')
    and (p.ingredient_id is null or p.pack_size is null)
    and (p.normalized_at is null or p.normalized_at < now() - interval '30 days')
  order by p.created_at
  limit least(greatest(p_limit, 1), 500);
$$;
revoke execute on function public.products_needing_normalization(int) from public, anon, authenticated;

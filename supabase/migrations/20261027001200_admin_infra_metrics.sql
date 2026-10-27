-- Infrastructure cost panel for the admin dashboard: database size, the biggest tables, scraper
-- traffic (total and through a paid proxy) and how much of each night's data actually changed.

create or replace function public.admin_infra_metrics() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'tables', (select coalesce(jsonb_agg(t order by t.bytes desc), '[]') from (
        select c.relname as name, c.reltuples::bigint as rows, pg_total_relation_size(c.oid) as bytes
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
        order by pg_total_relation_size(c.oid) desc limit 8) t),
    'scraper_24h', (select jsonb_build_object(
        'bytes', coalesce(sum(bytes_downloaded), 0),
        'proxy_bytes', coalesce(sum(bytes_downloaded) filter (where via_proxy), 0),
        'rows_written', coalesce(sum(rows_ingested), 0),
        'rows_unchanged', coalesce(sum(rows_unchanged), 0))
      from public.scraper_runs where started_at > now() - interval '24 hours'),
    'scraper_30d', (select jsonb_build_object(
        'bytes', coalesce(sum(bytes_downloaded), 0),
        'proxy_bytes', coalesce(sum(bytes_downloaded) filter (where via_proxy), 0))
      from public.scraper_runs where started_at > now() - interval '30 days'),
    'stores_by_chain', (select coalesce(jsonb_object_agg(chain_code, n), '{}') from (
        select chain_code, count(*) n from public.stores where is_active group by chain_code) s),
    'stores_without_location', (select count(*) from public.stores where is_active and lat is null),
    'open_store_requests', (select count(*) from public.store_requests where status = 'open')
  );
$$;
revoke execute on function public.admin_infra_metrics() from public, anon, authenticated;

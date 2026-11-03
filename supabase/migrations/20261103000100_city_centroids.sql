-- Cities whose stores have no map pin yet were missing from the city list (store_cities only used pinned stores),
-- so their stores could not be chosen at all. A town's own centre (from OpenStreetMap, filled by the nightly job)
-- stands in until a store there is pinned. The app needs a coordinate for every listed city, so a city with neither
-- a pinned store nor a centre is still left out.

create table if not exists public.city_centroids (
  city text primary key,            -- the normalised name used by store_cities()
  lat double precision not null,
  lng double precision not null,
  source text not null default 'osm',
  updated_at timestamptz not null default now()
);
alter table public.city_centroids enable row level security;
drop policy if exists "city centroids are public" on public.city_centroids;
create policy "city centroids are public" on public.city_centroids for select using (true);
grant select on public.city_centroids to anon, authenticated;

create or replace function public.store_cities()
returns table (city text, stores integer, chains text[], lat double precision, lng double precision)
language sql stable set search_path = public as $$
  select c.city, count(*)::int, array_agg(distinct c.chain_code order by c.chain_code),
         coalesce(avg(c.lat), max(cc.lat)), coalesce(avg(c.lng), max(cc.lng))
  from (
    select s.chain_code, s.lat, s.lng,
           -- "гр. Варна", "ВАРНА" and "Варна" are the same city
           initcap(btrim(regexp_replace(s.city, '^\s*(гр\.|с\.|град)\s*', '', 'i'))) as city
    from public.stores s
    where s.is_active and s.city is not null
  ) c
  left join public.city_centroids cc on cc.city = c.city
  where c.city <> ''
  group by c.city
  having coalesce(avg(c.lat), max(cc.lat)) is not null
  order by count(*) desc, c.city;
$$;

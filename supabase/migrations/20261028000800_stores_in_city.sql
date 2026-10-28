-- Every active store in a city, with or without coordinates. The store step lists them all, so a store with
-- prices can be chosen before it has a map pin (pins are filled in by the nightly matching: OpenStreetMap,
-- Google Places, address geocoding). The city name is normalised the same way as in store_cities().
create or replace function public.stores_in_city(p_city text)
returns table (id uuid, chain_code text, name text, address text, city text, lat double precision, lng double precision)
language sql stable set search_path = public as $$
  select s.id, s.chain_code, s.name, s.address, s.city, s.lat, s.lng
  from public.stores s
  where s.is_active
    and initcap(btrim(regexp_replace(s.city, '^\s*(гр\.|с\.|град)\s*', '', 'i')))
        = initcap(btrim(regexp_replace(p_city, '^\s*(гр\.|с\.|град)\s*', '', 'i')))
  order by (s.lat is null) desc, s.chain_code, s.name  -- stores without a pin first: the app lists those by address
  limit 400;
$$;
revoke execute on function public.stores_in_city(text) from public, anon;
grant execute on function public.stores_in_city(text) to authenticated;

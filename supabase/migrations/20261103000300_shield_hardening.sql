-- Operation Shield: defence in depth on top of RLS.
--
-- 1. nearest_stores / haversine_km: out-of-range or NaN coordinates (a spoofed GPS fix, a bad client) raised
--    "input is out of range" inside asin() and returned a 500. Invalid input now returns no rows, and rounding
--    can no longer push asin() past 1 for antipodal points.
-- 2. Table privileges: the anon and authenticated roles kept Supabase's default INSERT/UPDATE/DELETE/TRUNCATE on
--    every table. RLS already blocks those writes, but TRUNCATE is not subject to RLS, and a policy mistake would
--    otherwise open a table. Clients keep exactly the writes the app performs; everything else is server-only
--    (service role).

create or replace function public.haversine_km(lat1 double precision, lng1 double precision,
                                               lat2 double precision, lng2 double precision)
returns double precision
language sql immutable
set search_path to 'public'
as $function$
  select 2 * 6371 * asin(least(1.0, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  )));
$function$;

create or replace function public.nearest_stores(p_lat double precision, p_lng double precision,
                                                 p_chains text[] default null, p_limit integer default 20)
returns table(id uuid, chain_code text, name text, address text, city text, lat double precision,
              lng double precision, distance_km double precision)
language sql stable
set search_path to 'public'
as $function$
  select s.id, s.chain_code, s.name, s.address, s.city, s.lat, s.lng,
         public.haversine_km(p_lat, p_lng, s.lat, s.lng) as distance_km
  from public.stores s
  where p_lat between -90 and 90 and p_lng between -180 and 180   -- false for null and NaN as well
    and s.is_active and s.lat is not null and s.lng is not null
    and (p_chains is null or s.chain_code = any (p_chains))
  order by distance_km
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$function$;

do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p') loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
    if t not in ('preferences', 'consents') then
      execute format('revoke insert, update, delete on public.%I from authenticated', t);
    end if;
  end loop;
end $$;

-- What the app writes directly (each also gated by its RLS policy):
revoke update, delete on public.consents from authenticated;                      -- consents are append-only
grant update (checked) on public.grocery_items to authenticated;                 -- tick an item
grant update (display_name, locale) on public.profiles to authenticated;         -- not quota or trial columns
grant insert (chain_code, city, note) on public.store_requests to authenticated;
grant insert (category, message, menu_id, recipe_name, app_version, device, locale) on public.support_tickets to authenticated;

-- Tables created later must not inherit the broad defaults either.
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;

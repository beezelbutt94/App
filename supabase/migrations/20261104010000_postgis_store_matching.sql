-- Live database migration mirrored for reproducible deployments.
create extension if not exists postgis with schema extensions;
alter table public.stores add column if not exists location extensions.geography(Point,4326)
generated always as (
 case when lat between -90 and 90 and lng between -180 and 180
 then extensions.ST_SetSRID(extensions.ST_MakePoint(lng,lat),4326)::extensions.geography
 else null end
) stored;
create index if not exists stores_location_gist on public.stores using gist(location)
where is_active and location is not null;
create or replace function public.match_nearest_store(p_lat double precision,p_lng double precision)
returns table(store_id uuid,internal_store_id text,store_name text,distance_m double precision)
language plpgsql stable security invoker set search_path = ''
as $$
begin
 if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
  raise exception 'Invalid coordinates' using errcode='22023';
 end if;
 return query
 select s.id,s.external_id,s.name,
 extensions.ST_Distance(s.location,extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng,p_lat),4326)::extensions.geography)
 from public.stores s
 where s.is_active and s.location is not null
 and extensions.ST_DWithin(s.location,extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng,p_lat),4326)::extensions.geography,500)
 order by s.location operator(extensions.<->) extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng,p_lat),4326)::extensions.geography
 limit 1;
end $$;
revoke all on function public.match_nearest_store(double precision,double precision) from public,anon;
grant execute on function public.match_nearest_store(double precision,double precision) to authenticated;

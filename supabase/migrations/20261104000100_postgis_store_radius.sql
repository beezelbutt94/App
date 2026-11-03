-- v0.6: spatial index and bounded store lookup; preserves existing lat/lng and nearest_stores.
create extension if not exists postgis with schema extensions;
alter table public.stores add column if not exists geo geography(Point,4326);
update public.stores set geo = extensions.ST_SetSRID(extensions.ST_MakePoint(lng,lat),4326)::geography
 where lat between -90 and 90 and lng between -180 and 180 and geo is null;
create index if not exists stores_geo_gist_idx on public.stores using gist(geo) where is_active;
create or replace function public.stores_within_500m(p_lat double precision,p_lng double precision)
returns table(store_id uuid, distance_m double precision)
language sql stable security invoker set search_path = ''
as $$
 select s.id, extensions.ST_Distance(s.geo, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng,p_lat),4326)::geography)
 from public.stores s
 where p_lat between -90 and 90 and p_lng between -180 and 180
   and s.is_active and s.geo is not null
   and extensions.ST_DWithin(s.geo,extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng,p_lat),4326)::geography,500)
 order by 2, s.id limit 20
$$;
revoke all on function public.stores_within_500m(double precision,double precision) from public,anon;
grant execute on function public.stores_within_500m(double precision,double precision) to authenticated;
-- Keep geography consistent with future changes from existing scraper code.
create or replace function public.stores_sync_geo() returns trigger language plpgsql set search_path = '' as $$
begin
 new.geo := case when new.lat between -90 and 90 and new.lng between -180 and 180
  then extensions.ST_SetSRID(extensions.ST_MakePoint(new.lng,new.lat),4326)::geography else null end;
 return new;
end $$;
drop trigger if exists stores_geo_sync on public.stores;
create trigger stores_geo_sync before insert or update of lat,lng on public.stores
for each row execute function public.stores_sync_geo();

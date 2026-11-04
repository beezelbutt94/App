-- Spatial lookup for active stores. Google-derived coordinates older than 30 days
-- are excluded from proximity results until refreshed by the existing scraper.
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
alter table public.stores add column if not exists geo extensions.geography(Point,4326);
create or replace function public.sync_store_geo() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.geo := case when new.lat between -90 and 90 and new.lng between -180 and 180
    then extensions.ST_SetSRID(extensions.ST_MakePoint(new.lng,new.lat),4326)::extensions.geography
    else null end;
  return new;
end $$;
drop trigger if exists trg_sync_store_geo on public.stores;
create trigger trg_sync_store_geo before insert or update of lat,lng on public.stores
for each row execute function public.sync_store_geo();
update public.stores set geo = extensions.ST_SetSRID(extensions.ST_MakePoint(lng,lat),4326)::extensions.geography
 where lat between -90 and 90 and lng between -180 and 180 and geo is null;
create index if not exists stores_geo_gist_idx on public.stores using gist(geo) where is_active;
create or replace function public.stores_within_500m(p_lat double precision,p_lng double precision)
returns table(store_id uuid,distance_m double precision)
language sql stable security invoker set search_path = ''
as $$
  select s.id,
    extensions.ST_Distance(s.geo,extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng,p_lat),4326)::extensions.geography)
  from public.stores s
  where p_lat between -90 and 90 and p_lng between -180 and 180
    and s.is_active and s.geo is not null
    and (s.location_source is distinct from 'google'
         or (s.located_at is not null and s.located_at >= now() - interval '30 days'))
    and extensions.ST_DWithin(s.geo,extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng,p_lat),4326)::extensions.geography,500)
  order by 2,s.id limit 20
$$;
revoke all on function public.stores_within_500m(double precision,double precision) from public,anon;
grant execute on function public.stores_within_500m(double precision,double precision) to authenticated;

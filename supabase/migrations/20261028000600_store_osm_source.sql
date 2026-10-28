-- Store points matched to OpenStreetMap shops (Overpass) get their own source. Unlike Google points they have
-- no cache limit (ODbL), so they are never refreshed or cleared.
alter table public.stores drop constraint stores_location_source_check;
alter table public.stores add constraint stores_location_source_check
  check (location_source in ('retailer', 'osm', 'nominatim', 'google'));

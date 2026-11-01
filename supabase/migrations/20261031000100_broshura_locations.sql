-- Store points taken from Broshura.bg store pages (schema.org Store markup) get their own source, so they can be
-- told apart from retailer, OpenStreetMap, Nominatim and Google points (and removed together if ever needed).
alter table public.stores drop constraint stores_location_source_check;
alter table public.stores add constraint stores_location_source_check
  check (location_source in ('retailer', 'osm', 'nominatim', 'google', 'broshura'));

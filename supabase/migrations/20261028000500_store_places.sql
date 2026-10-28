-- Store coordinates from the Google Places API.
--
-- Google's terms let us keep a place ID indefinitely but cache its coordinates for at most 30 days, so
-- every point remembers where it came from and when: the nightly scraper refreshes Google points older
-- than 25 days (Place Details, location only) and clears any older than 30 days it could not refresh.
alter table public.stores
  add column google_place_id text,
  add column location_source text check (location_source in ('retailer', 'nominatim', 'google')),
  add column located_at timestamptz;

-- One Google place belongs to one store (two stores on the same place means a bad match).
create unique index stores_google_place_idx on public.stores (google_place_id) where google_place_id is not null;
create index stores_google_located_idx on public.stores (located_at) where location_source = 'google';

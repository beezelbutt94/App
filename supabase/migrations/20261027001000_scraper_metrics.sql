-- Scraper cost metrics for the admin dashboard: download volume (and whether it went through a
-- paid proxy) and how many price rows a run actually changed versus found identical.
alter table public.scraper_runs
  add column bytes_downloaded bigint not null default 0 check (bytes_downloaded >= 0),
  add column via_proxy boolean not null default false,
  add column rows_unchanged int not null default 0 check (rows_unchanged >= 0);

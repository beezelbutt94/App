-- Public, sourced KoShiYam announcements. No writable client path; all posts require
-- a separately approved service/editorial workflow and a future publication timestamp.
create table public.product_announcements (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('release','improvement','maintenance')),
  title text not null check (char_length(title) between 5 and 180),
  body text not null check (char_length(body) between 10 and 4000),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$' and char_length(source_url) <= 2048),
  published_at timestamptz not null,
  maintenance_starts_at timestamptz,
  maintenance_ends_at timestamptz,
  created_at timestamptz not null default now(),
  constraint maintenance_window_only check (
    (kind <> 'maintenance' and maintenance_starts_at is null and maintenance_ends_at is null) or
    (kind = 'maintenance' and maintenance_starts_at is not null and maintenance_ends_at is not null and
     maintenance_ends_at > maintenance_starts_at)
  )
);
create index product_announcements_feed_idx on public.product_announcements(published_at desc);
alter table public.product_announcements enable row level security;
revoke all on public.product_announcements from public,anon,authenticated;
grant select on public.product_announcements to anon,authenticated;
create policy product_announcements_public_read on public.product_announcements
  for select to anon,authenticated using (published_at <= now());
comment on table public.product_announcements is
  'Verified public release notes and explicitly approved maintenance notices; no client publishing permission.';

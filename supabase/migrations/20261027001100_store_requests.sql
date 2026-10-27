-- National coverage UX: a city selector (fallback when GPS fails, or planning for another city)
-- and "Can't find your store?" requests that reach the admin dashboard and the maintenance agent.

/** Every city that has active stores with coordinates, with its chains and centre point. */
create or replace function public.store_cities()
returns table (city text, stores int, chains text[], lat double precision, lng double precision)
language sql stable set search_path = public as $$
  select c.city, count(*)::int, array_agg(distinct c.chain_code order by c.chain_code), avg(c.lat), avg(c.lng)
  from (
    select s.chain_code, s.lat, s.lng,
           -- "гр. Варна", "ВАРНА" and "Варна" are the same city
           initcap(btrim(regexp_replace(s.city, '^\s*(гр\.|с\.|град)\s*', '', 'i'))) as city
    from public.stores s
    where s.is_active and s.city is not null and s.lat is not null and s.lng is not null
  ) c
  where c.city <> ''
  group by c.city
  order by count(*) desc, c.city;
$$;
grant execute on function public.store_cities() to authenticated;

create table public.store_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  chain_code text references public.chains (code),
  city text not null check (length(btrim(city)) between 2 and 80),
  note text check (note is null or length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'added', 'rejected')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index store_requests_open_idx on public.store_requests (created_at desc) where status = 'open';

-- Counted outside row level security (a policy may not query its own table).
create or replace function public.store_requests_today(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.store_requests
  where user_id = p_user and created_at > now() - interval '1 day';
$$;
revoke execute on function public.store_requests_today(uuid) from public, anon;
grant execute on function public.store_requests_today(uuid) to authenticated;

alter table public.store_requests enable row level security;
-- Users file and see their own requests; at most 5 a day. Only the service role resolves them.
create policy store_requests_insert_own on public.store_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.store_requests_today((select auth.uid())) < 5);
create policy store_requests_select_own on public.store_requests
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.store_requests from anon, authenticated;
grant select on public.store_requests to authenticated;
grant insert (chain_code, city, note) on public.store_requests to authenticated;

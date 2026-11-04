-- Blast-radius isolation for the nightly price job (GitHub Actions / Railway).
--
-- The job used to connect as `postgres`, so a leaked DATABASE_URL (a compromised GitHub Action, a malicious
-- workflow change, a leaked log) exposed every table: users, menus, subscriptions, admin data. It now has its own
-- login role that can only touch what ingestion writes: stores, products, prices, scraper runs and town centres,
-- plus the two maintenance functions it calls and the one Vault secret it reads (the TinyFish key). It cannot read
-- profiles, preferences, menus, grocery lists, subscriptions, Stripe events, support tickets or admin tables.
--
-- The password is not set here (migrations live in git). Set it once in production, store it in Vault, and point
-- the DATABASE_URL secret at this role: see docs/SECURITY_ARCHITECTURE.md.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'koshiyam_scraper') then
    create role koshiyam_scraper login noinherit nocreatedb nocreaterole noreplication;
  end if;
end $$;

alter role koshiyam_scraper set statement_timeout = '10min';
alter role koshiyam_scraper connection limit 4;

grant usage on schema public to koshiyam_scraper;
do $$ begin execute format('grant temporary on database %I to koshiyam_scraper', current_database()); end $$;

-- Reference data it reads.
grant select on public.chains, public.ingredients, public.ingredient_aliases to koshiyam_scraper;
-- What ingestion writes.
grant select, insert, update on public.stores, public.products, public.scraper_runs to koshiyam_scraper;
grant select, insert, update, delete on public.city_centroids to koshiyam_scraper;  -- reference data, recomputed nightly
grant select, insert, update, delete on public.prices to koshiyam_scraper;  -- delete: pruning prices older than 90 days
grant usage on all sequences in schema public to koshiyam_scraper;
grant execute on function public.quarantine_glitch_prices(numeric, integer) to koshiyam_scraper;
grant execute on function public.refresh_baseline_prices(integer) to koshiyam_scraper;

-- RLS stays on: the role gets policies on exactly these tables and nothing else.
do $$
declare t text;
begin
  foreach t in array array['chains', 'ingredients', 'ingredient_aliases'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'scraper_read') then
      execute format('create policy scraper_read on public.%I for select to koshiyam_scraper using (true)', t);
    end if;
  end loop;
  foreach t in array array['stores', 'products', 'prices', 'scraper_runs', 'city_centroids'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'scraper_write') then
      execute format('create policy scraper_write on public.%I for all to koshiyam_scraper using (true) with check (true)', t);
    end if;
  end loop;
end $$;

-- The TinyFish key from Vault, and nothing else from it (plpgsql: no Vault needed when this file is applied).
create or replace function public.scraper_secret(p_name text)
returns text
language plpgsql stable security definer
set search_path to ''
as $$
declare v text;
begin
  if p_name is distinct from 'koshiyam_tinyfish_api_key' then
    raise exception 'secret % is not available to the price job', p_name using errcode = '42501';
  end if;
  select decrypted_secret into v from vault.decrypted_secrets where name = p_name;
  return v;
end $$;
revoke all on function public.scraper_secret(text) from public, anon, authenticated;
grant execute on function public.scraper_secret(text) to koshiyam_scraper;

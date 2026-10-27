-- Row level security. Users only ever see their own rows; catalog data is read-only for
-- signed-in users; every write to catalog, billing and menus goes through the service role
-- (backend / scrapers), which bypasses RLS.

alter table public.profiles enable row level security;
alter table public.preferences enable row level security;
alter table public.consents enable row level security;
alter table public.allergens enable row level security;
alter table public.chains enable row level security;
alter table public.stores enable row level security;
alter table public.ingredients enable row level security;
alter table public.ingredient_aliases enable row level security;
alter table public.products enable row level security;
alter table public.prices enable row level security;
alter table public.baseline_prices enable row level security;
alter table public.scraper_runs enable row level security;
alter table public.menus enable row level security;
alter table public.grocery_items enable row level security;
alter table public.subscriptions enable row level security;
alter table public.stripe_events enable row level security;

-- Profiles: read and edit your own, but never the billing / quota columns.
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated;
grant update (display_name, locale) on public.profiles to authenticated;

create policy preferences_all_own on public.preferences
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Consents are append-only evidence.
create policy consents_select_own on public.consents
  for select to authenticated using (user_id = (select auth.uid()));
create policy consents_insert_own on public.consents
  for insert to authenticated with check (user_id = (select auth.uid()));

-- Public catalog.
create policy allergens_read on public.allergens for select to anon, authenticated using (true);
create policy chains_read on public.chains for select to anon, authenticated using (true);
create policy stores_read on public.stores for select to authenticated using (is_active);
create policy ingredients_read on public.ingredients for select to authenticated using (true);
create policy ingredient_aliases_read on public.ingredient_aliases for select to authenticated using (true);
create policy products_read on public.products for select to authenticated using (true);
create policy prices_read on public.prices for select to authenticated using (true);
create policy baseline_prices_read on public.baseline_prices for select to authenticated using (true);

-- Menus & grocery lists: owner reads; owner may tick items off the grocery list.
create policy menus_select_own on public.menus
  for select to authenticated using (user_id = (select auth.uid()));
create policy grocery_items_select_own on public.grocery_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy grocery_items_check_own on public.grocery_items
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.grocery_items from authenticated;
grant update (checked) on public.grocery_items to authenticated;

create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

-- scraper_runs and stripe_events: service role only (no policies => no access).

-- Functions callable from the app.
revoke execute on function public.refresh_baseline_prices(int) from public, anon, authenticated;
revoke execute on function public.has_active_subscription(uuid) from public, anon, authenticated;

-- The app may only ask about its own subscription.
create or replace function public.my_subscription_active() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_active_subscription((select auth.uid()));
$$;
revoke execute on function public.my_subscription_active() from public, anon;
grant execute on function public.my_subscription_active() to authenticated;
grant execute on function public.nearest_stores(double precision, double precision, text[], int) to authenticated;

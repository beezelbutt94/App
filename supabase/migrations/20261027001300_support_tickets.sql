-- In-app "Report an issue": users file tickets from the app, each one is auto-tagged so the admin
-- dashboard can separate a bad recipe from a billing problem, and the maintenance agent reads them.

/** Tag from the user's chosen category, or from keywords (BG and EN) when they picked "other". */
create or replace function public.classify_ticket(p_category text, p_message text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_category in ('bad_recipe', 'billing', 'app_bug', 'store_data') then p_category
    when lower(p_message) ~ '(плащ|такс|абонамент|карт|фактур|възстанов|върн.*пари|refund|charge|billing|payment|subscri|invoice|card|stripe|trial|пробн)'
      then 'billing'
    when lower(p_message) ~ '(рецепт|ястие|вкус|готв|съставк|порци|калори|алерг|recipe|dish|taste|cook|ingredient|portion|calorie|allerg)'
      then 'bad_recipe'
    when lower(p_message) ~ '(цен|магазин|промоц|наличн|price|store|shop|promo|offer|out of stock)'
      then 'store_data'
    when lower(p_message) ~ '(срив|бъг|грешк|не работи|забив|затваря|crash|bug|error|freez|not working|doesn''t work|broken)'
      then 'app_bug'
    else 'other'
  end;
$$;

create table public.support_tickets (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  category text not null default 'other' check (category in ('bad_recipe', 'billing', 'app_bug', 'store_data', 'other')),
  tag text not null default 'other',
  message text not null check (length(btrim(message)) between 5 and 2000),
  menu_id uuid references public.menus (id) on delete set null,
  recipe_name text check (recipe_name is null or length(recipe_name) <= 200),
  app_version text check (app_version is null or length(app_version) <= 40),
  device text check (device is null or length(device) <= 120),
  locale text check (locale is null or locale in ('bg', 'en')),
  status text not null default 'open' check (status in ('open', 'resolved')),
  admin_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index support_tickets_open_idx on public.support_tickets (created_at desc) where status = 'open';

create or replace function public.support_tickets_tag() returns trigger
language plpgsql set search_path = public as $$
begin
  new.tag := public.classify_ticket(new.category, new.message);
  return new;
end;
$$;
create trigger support_tickets_tag before insert on public.support_tickets
  for each row execute function public.support_tickets_tag();

-- Counted outside row level security (a policy may not query its own table).
create or replace function public.support_tickets_today(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.support_tickets
  where user_id = p_user and created_at > now() - interval '1 day';
$$;
revoke execute on function public.support_tickets_today(uuid) from public, anon;
grant execute on function public.support_tickets_today(uuid) to authenticated;

alter table public.support_tickets enable row level security;
-- Users file and read their own tickets, at most 10 a day, and may only attach their own menus.
create policy support_tickets_insert_own on public.support_tickets
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.support_tickets_today((select auth.uid())) < 10
    and (menu_id is null or exists (select 1 from public.menus m where m.id = menu_id and m.user_id = (select auth.uid())))
  );
create policy support_tickets_select_own on public.support_tickets
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.support_tickets from anon, authenticated;
grant select (id, category, tag, message, menu_id, recipe_name, status, created_at, resolved_at)
  on public.support_tickets to authenticated;
grant insert (category, message, menu_id, recipe_name, app_version, device, locale)
  on public.support_tickets to authenticated;

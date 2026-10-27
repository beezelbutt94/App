-- Recipe swapping and the culinary taxonomy.
-- Recipes live inside menus.plan (jsonb), where every recipe carries `difficulty`, `cuisine` and
-- `prep_minutes`. The enums below give those values a single definition in the database and are
-- used by the swap log.

create type public.difficulty_level as enum ('novice', 'moderate', 'test_of_skill', 'master_chef');
create type public.swap_reason as enum ('too_difficult', 'too_expensive', 'dislike_taste');

-- Pack size of the chosen product, in the ingredient's base unit. Lets a swap know exactly how much
-- of each pack is left over after the other meals (older rows fall back to menus.cost_breakdown).
alter table public.grocery_items
  add column pack_size numeric(12, 4) check (pack_size is null or pack_size > 0);

create table public.menu_swaps (
  id bigint generated always as identity primary key,
  menu_id uuid not null references public.menus (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day int not null check (day >= 0),
  meal_index int not null check (meal_index >= 0),
  reason public.swap_reason not null,
  old_recipe_name text not null,
  new_recipe_name text not null,
  old_difficulty public.difficulty_level,
  new_difficulty public.difficulty_level,
  extra_cost_eur numeric(10, 2) not null default 0,  -- what the new packs added to the shopping list
  created_at timestamptz not null default now()
);
create index menu_swaps_menu_idx on public.menu_swaps (menu_id);
create index menu_swaps_user_idx on public.menu_swaps (user_id, created_at desc);

alter table public.menu_swaps enable row level security;
create policy menu_swaps_select_own on public.menu_swaps
  for select to authenticated using (user_id = (select auth.uid()));

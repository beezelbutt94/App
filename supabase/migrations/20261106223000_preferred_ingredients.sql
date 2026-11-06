-- User-selected foods are preferences, not a substitute for allergen and diet rules.
alter table public.preferences
  add column if not exists preferred_ingredients text[] not null default '{}'::text[];
alter table public.preferences
  add constraint preferred_ingredients_limit check (cardinality(preferred_ingredients) <= 200);

-- User-selected foods are preferences, not a substitute for allergen and diet rules.
-- Idempotent because production may receive this additive column before repository rollout.
alter table public.preferences
  add column if not exists preferred_ingredients text[] not null default '{}'::text[];
do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.preferences'::regclass
      and conname = 'preferred_ingredients_limit'
  ) then
    alter table public.preferences
      add constraint preferred_ingredients_limit
      check (cardinality(preferred_ingredients) <= 200);
  end if;
end
$migration$;

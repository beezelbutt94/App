-- Recovered from production's migration ledger (version 20261106205504, read on 12 December 2026): production ran
-- the statements below on 6 November; this file had been missing from the repository, so a clean replay had no
-- preferences.preferred_ingredients although the website's settings page and the planner read it.
alter table public.preferences add column if not exists preferred_ingredients text[] not null default '{}'::text[];
alter table public.preferences add constraint preferred_ingredients_limit check (cardinality(preferred_ingredients) <= 200);

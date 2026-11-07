-- Additive recipe-book pins and operational (non-public-navigation) preference taxonomy.
-- Apply only after recipe catalog + personal_recipe_drafts migrations have been reviewed.
create table if not exists public.recipe_pins (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id,recipe_id)
);
create index if not exists recipe_pins_owner_recent on public.recipe_pins(owner_id,created_at desc);
alter table public.recipe_pins enable row level security;
revoke all on public.recipe_pins from public,anon,authenticated;
grant select,insert,delete on public.recipe_pins to authenticated;
drop policy if exists recipe_pins_select_own on public.recipe_pins;
create policy recipe_pins_select_own on public.recipe_pins
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists recipe_pins_insert_own on public.recipe_pins;
create policy recipe_pins_insert_own on public.recipe_pins
  for insert to authenticated with check (
    owner_id=(select auth.uid()) and exists (
      select 1 from public.recipe_versions rv
      where rv.recipe_id=recipe_pins.recipe_id and rv.published_at is not null
    ));
drop policy if exists recipe_pins_delete_own on public.recipe_pins;
create policy recipe_pins_delete_own on public.recipe_pins
  for delete to authenticated using (owner_id=(select auth.uid()));

-- Operational tags have explicit provenance, are version-scoped and cannot mutate published versions.
-- Do not infer allergens or dietary safety from tags; the menu planner's hard checks remain authoritative.
create table if not exists public.recipe_operational_tags (
  recipe_version_id uuid not null references public.recipe_versions(id) on delete restrict,
  tag text not null check (tag ~ '^[a-z][a-z0-9_]{1,63}$'),
  evidence text not null check (char_length(evidence) between 3 and 2048),
  reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (recipe_version_id,tag)
);
create index if not exists recipe_operational_tags_lookup on public.recipe_operational_tags(tag,recipe_version_id) where reviewed;
alter table public.recipe_operational_tags enable row level security;
revoke all on public.recipe_operational_tags from public,anon,authenticated;
-- No authenticated writes: trusted service role handles editorial classification.
grant select on public.recipe_operational_tags to authenticated;
drop policy if exists recipe_operational_tags_published_select on public.recipe_operational_tags;
create policy recipe_operational_tags_published_select on public.recipe_operational_tags
  for select to authenticated using (reviewed and exists (
    select 1 from public.recipe_versions rv
    where rv.id=recipe_version_id and rv.published_at is not null
  ));

alter table public.personal_recipe_drafts
  add column if not exists prep_minutes integer not null default 0 check (prep_minutes between 0 and 1440),
  add column if not exists servings integer not null default 1 check (servings between 1 and 100);
revoke update on public.personal_recipe_drafts from authenticated;
grant update (title,source_url,notes,ingredients_text,instructions_text,prep_minutes,servings,updated_at)
  on public.personal_recipe_drafts to authenticated;

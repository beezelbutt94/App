-- KoShiYam recipe catalog v1. Additive, no changes to existing menus, products, or Android payloads.
-- Existing public.ingredients (TEXT ids), ingredient_aliases, products, and prices remain canonical.
-- Publication and mapping approvals are privileged backend operations, never client operations.

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9_-]{2,127}$'),
  created_at timestamptz not null default now()
);

-- Immutable once published. Each historical version keeps its exact ingredient/instruction snapshot.
create table public.recipe_versions (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete restrict,
  version_no int not null check (version_no > 0),
  title_bg text not null check (char_length(title_bg) between 2 and 240),
  title_en text not null check (char_length(title_en) between 2 and 240),
  summary_bg text,
  summary_en text,
  meal_types text[] not null check (cardinality(meal_types) between 1 and 4 and
    meal_types <@ array['breakfast','lunch','dinner','snack']::text[]),
  cuisine text not null default 'bulgarian',
  difficulty text not null default 'novice'
    check (difficulty in ('novice','moderate','test_of_skill','master_chef')),
  servings numeric(6,2) not null default 1 check (servings > 0 and servings <= 100),
  prep_minutes int not null default 0 check (prep_minutes between 0 and 1440),
  cook_minutes int not null default 0 check (cook_minutes between 0 and 1440),
  tags text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 16384),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (recipe_id, version_no),
  unique (recipe_id, id)
);
create index recipe_versions_published_idx on public.recipe_versions (recipe_id, version_no desc)
  where published_at is not null;

-- Ingredient amounts are for one portion in recipe units; canonical ingredient base units
-- continue to be kg/l/pc. No float math is used for stored recipe quantities.
create table public.recipe_ingredients (
  recipe_version_id uuid not null references public.recipe_versions(id) on delete restrict,
  position smallint not null check (position between 1 and 250),
  ingredient_id text not null references public.ingredients(id) on delete restrict,
  quantity_per_portion numeric(12,4) not null check (quantity_per_portion > 0),
  unit text not null check (unit in ('g','ml','pc','tsp','tbsp')),
  preparation_bg text,
  preparation_en text,
  optional boolean not null default false,
  primary key (recipe_version_id, position)
);
create index recipe_ingredients_ingredient_idx on public.recipe_ingredients (ingredient_id, recipe_version_id);

create table public.recipe_steps (
  recipe_version_id uuid not null references public.recipe_versions(id) on delete restrict,
  position smallint not null check (position between 1 and 100),
  instruction_bg text not null check (char_length(instruction_bg) between 2 and 4000),
  instruction_en text not null check (char_length(instruction_en) between 2 and 4000),
  duration_minutes int check (duration_minutes between 0 and 1440),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 4096),
  primary key (recipe_version_id, position)
);

-- A materialized *derived* nutrition snapshot, never an AI assertion.
-- A missing or incomplete value stays NULL and fails strict calorie eligibility.
create table public.recipe_nutrition (
  recipe_version_id uuid primary key references public.recipe_versions(id) on delete restrict,
  kcal_per_portion numeric(10,2) check (kcal_per_portion >= 0),
  protein_g_per_portion numeric(10,2) check (protein_g_per_portion >= 0),
  carbs_g_per_portion numeric(10,2) check (carbs_g_per_portion >= 0),
  fat_g_per_portion numeric(10,2) check (fat_g_per_portion >= 0),
  fiber_g_per_portion numeric(10,2) check (fiber_g_per_portion >= 0),
  complete boolean not null default false,
  verified boolean not null default false,
  calculation_version text not null,
  evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(evidence) = 'object' and octet_length(evidence::text) <= 8192),
  calculated_at timestamptz not null default now(),
  constraint complete_macros_required check (
    not complete or (kcal_per_portion is not null and protein_g_per_portion is not null
      and carbs_g_per_portion is not null and fat_g_per_portion is not null)),
  constraint verified_requires_complete check (not verified or complete)
);

-- tbsp/tsp values can only be converted with ingredient-specific, verified density data;
-- never assume that 15 ml of oil weighs the same as 15 ml of tomato paste.
create table public.ingredient_measure_conversions (
  ingredient_id text not null references public.ingredients(id) on delete restrict,
  from_unit text not null check (from_unit in ('tsp','tbsp')),
  base_quantity numeric(12,6) not null check (base_quantity > 0),
  base_unit text not null check (base_unit in ('kg','l','pc')),
  source_reference text not null,
  verified boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (ingredient_id, from_unit)
);

-- Raw scraped items generate ranked *candidates*, not automatic canonical mappings.
-- Approval must pass source provenance, packaging, ingredient class, and allergen gates.
create table public.product_ingredient_match_candidates (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  ingredient_id text not null references public.ingredients(id) on delete restrict,
  method text not null check (method in ('barcode','alias','lexical','vector','agent','manual')),
  model_version text not null check (char_length(model_version) between 1 and 80),
  score numeric(5,4) not null check (score between 0 and 1),
  proposed_pack_size numeric(12,4) check (proposed_pack_size > 0),
  proposed_pack_unit text check (proposed_pack_unit in ('kg','l','pc')),
  evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(evidence) = 'object' and octet_length(evidence::text) <= 8192),
  status text not null default 'pending' check (status in ('pending','rejected','approved')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (product_id, ingredient_id, method, model_version),
  constraint review_state_consistent check (
    (status = 'pending' and reviewed_at is null and reviewed_by is null)
    or (status <> 'pending' and reviewed_at is not null and reviewed_by is not null))
);
create index recipe_matches_pending_idx on public.product_ingredient_match_candidates (created_at)
  where status = 'pending';

-- Verified product-label evidence is separate from ingredient identity and cannot be guessed by vector search.
-- Empty declared arrays only mean no allergen declarations when verified = true.
create table public.product_label_evidence (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  label_text text not null check (char_length(label_text) between 1 and 16000),
  label_locale text not null check (label_locale in ('bg','en')),
  contains_allergens text[] not null default '{}',
  may_contain_allergens text[] not null default '{}',
  source_kind text not null check (source_kind in ('manufacturer','retailer','other')),
  source_url text check (source_url is null or (source_url ~ '^https://' and char_length(source_url) <= 2048)),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[a-f0-9]{64}
-- Backend MUST lock this row FOR UPDATE and publish all changes in the same transaction.
create table public.recipe_catalog_control (
  singleton boolean primary key default true check (singleton = true),
  epoch bigint not null default 0 check (epoch >= 0),
  updated_at timestamptz not null default now()
);
insert into public.recipe_catalog_control (singleton, epoch) values (true, 0);

-- Version changes and tombstones, durable for Room catch-up after days offline.
create table public.recipe_catalog_changes (
  epoch bigint not null check (epoch > 0),
  recipe_id uuid not null references public.recipes(id) on delete restrict,
  recipe_version_id uuid,
  action text not null check (action in ('upsert','delete')),
  created_at timestamptz not null default now(),
  primary key (epoch, recipe_id),
  foreign key (recipe_id, recipe_version_id) references public.recipe_versions(recipe_id,id),
  constraint recipe_change_version check (
    (action = 'upsert' and recipe_version_id is not null)
    or (action = 'delete' and recipe_version_id is null))
);
create index recipe_catalog_changes_recipe_idx on public.recipe_catalog_changes(recipe_id, epoch desc);

-- Lock published versions and their components against accidental edits.
create function public.recipe_guard_published_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.published_at is not null then
      raise exception 'recipe must be assembled and validated before publication';
    end if;
    return new;
  end if;
  if old.published_at is not null then
    raise exception 'published recipe versions are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.published_at is not null then
    if not exists (select 1 from public.recipe_ingredients ri where ri.recipe_version_id = new.id)
       or not exists (select 1 from public.recipe_steps rs where rs.recipe_version_id = new.id)
       or not exists (select 1 from public.recipe_nutrition rn
                      where rn.recipe_version_id = new.id and rn.complete and rn.verified) then
      raise exception 'cannot publish incomplete ingredients, instructions or verified nutrition';
    end if;
    if exists (
      select 1 from public.recipe_ingredients ri
      join public.ingredients i on i.id = ri.ingredient_id
      where ri.recipe_version_id = new.id and not (
        (ri.unit = 'g' and i.base_unit = 'kg')
        or (ri.unit = 'ml' and i.base_unit = 'l')
        or (ri.unit = 'pc' and i.base_unit = 'pc')
        or (ri.unit in ('tsp','tbsp') and exists (
          select 1 from public.ingredient_measure_conversions mc
          where mc.ingredient_id = ri.ingredient_id and mc.from_unit = ri.unit
            and mc.base_unit = i.base_unit and mc.verified))
      )
    ) then
      raise exception 'cannot publish a recipe with unverified or incompatible measurement units';
    end if;
  end if;
  return new;
end;
$$;
create trigger recipe_versions_immutable before insert or update or delete on public.recipe_versions
  for each row execute function public.recipe_guard_published_version();

create function public.recipe_guard_published_parts() returns trigger
language plpgsql set search_path = '' as $$
declare version_id uuid;
begin
  if tg_op = 'DELETE' then version_id := old.recipe_version_id;
  else version_id := new.recipe_version_id; end if;
  if exists(select 1 from public.recipe_versions where id = version_id and published_at is not null) then
    raise exception 'published recipe components are immutable';
  end if;
  if tg_op = 'UPDATE' and new.recipe_version_id is distinct from old.recipe_version_id then
    if exists(select 1 from public.recipe_versions
              where id = old.recipe_version_id and published_at is not null) then
      raise exception 'published recipe components are immutable';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger recipe_ingredients_immutable before insert or update or delete on public.recipe_ingredients
  for each row execute function public.recipe_guard_published_parts();
create trigger recipe_steps_immutable before insert or update or delete on public.recipe_steps
  for each row execute function public.recipe_guard_published_parts();
create trigger recipe_nutrition_immutable before insert or update or delete on public.recipe_nutrition
  for each row execute function public.recipe_guard_published_parts();

create function public.recipe_measure_base_unit_guard() returns trigger
language plpgsql set search_path = '' as $$
declare expected text;
begin
  select i.base_unit into expected from public.ingredients i where i.id = new.ingredient_id;
  if expected is null or new.base_unit <> expected then
    raise exception 'conversion base_unit must match the canonical ingredient base_unit';
  end if;
  return new;
end;
$$;
create trigger recipe_measure_check before insert or update on public.ingredient_measure_conversions
  for each row execute function public.recipe_measure_base_unit_guard();

create function public.recipe_guard_verified_label() returns trigger
language plpgsql set search_path = '' as $
begin
  if old.verified then raise exception 'verified product labels are immutable'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$;
create trigger product_verified_label_immutable before update or delete on public.product_label_evidence
  for each row execute function public.recipe_guard_verified_label();

-- Explicit Data API grants (auto exposure was disabled for new tables in 2026).
-- Authenticated users may read only published recipes and verified conversions.
alter table public.recipes enable row level security;
alter table public.recipe_versions enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_steps enable row level security;
alter table public.recipe_nutrition enable row level security;
alter table public.ingredient_measure_conversions enable row level security;
alter table public.product_ingredient_match_candidates enable row level security;
alter table public.product_label_evidence enable row level security;
alter table public.recipe_catalog_control enable row level security;
alter table public.recipe_catalog_changes enable row level security;

revoke all on public.recipes, public.recipe_versions, public.recipe_ingredients,
  public.recipe_steps, public.recipe_nutrition, public.ingredient_measure_conversions,
  public.product_ingredient_match_candidates, public.product_label_evidence, public.recipe_catalog_control,
  public.recipe_catalog_changes from public, anon, authenticated;
grant select on public.recipes, public.recipe_versions, public.recipe_ingredients,
  public.recipe_steps, public.recipe_nutrition, public.ingredient_measure_conversions,
  public.product_label_evidence, public.recipe_catalog_control, public.recipe_catalog_changes to authenticated;
grant all on public.recipes, public.recipe_versions, public.recipe_ingredients,
  public.recipe_steps, public.recipe_nutrition, public.ingredient_measure_conversions,
  public.product_ingredient_match_candidates, public.product_label_evidence, public.recipe_catalog_control,
  public.recipe_catalog_changes to service_role;

create policy recipes_published_read on public.recipes for select to authenticated using (
  exists (select 1 from public.recipe_versions rv where rv.recipe_id = id and rv.published_at is not null)
);
create policy recipe_versions_published_read on public.recipe_versions for select to authenticated
  using (published_at is not null);
create policy recipe_ingredients_published_read on public.recipe_ingredients for select to authenticated
  using (exists (select 1 from public.recipe_versions rv
    where rv.id = recipe_version_id and rv.published_at is not null));
create policy recipe_steps_published_read on public.recipe_steps for select to authenticated
  using (exists (select 1 from public.recipe_versions rv
    where rv.id = recipe_version_id and rv.published_at is not null));
create policy recipe_nutrition_published_read on public.recipe_nutrition for select to authenticated
  using (exists (select 1 from public.recipe_versions rv
    where rv.id = recipe_version_id and rv.published_at is not null));
create policy recipe_conversions_verified_read on public.ingredient_measure_conversions
  for select to authenticated using (verified);
create policy recipe_verified_product_labels_read on public.product_label_evidence
  for select to authenticated using (verified);
create policy recipe_catalog_control_read on public.recipe_catalog_control
  for select to authenticated using (true);
create policy recipe_catalog_changes_read on public.recipe_catalog_changes
  for select to authenticated using (true);

-- Keep publisher/validation functions off the Data API until a reviewed backend RPC exists.
revoke execute on function public.recipe_guard_published_version() from public, anon, authenticated;
revoke execute on function public.recipe_guard_published_parts() from public, anon, authenticated;
revoke execute on function public.recipe_measure_base_unit_guard() from public, anon, authenticated;
revoke execute on function public.recipe_guard_verified_label() from public, anon, authenticated;
),
  observed_at timestamptz not null,
  verified boolean not null default false,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  constraint label_verification_has_reviewer check (
    not verified or (reviewed_by is not null and reviewed_at is not null)),
  unique (product_id, evidence_sha256)
);
create index product_label_verified_idx on public.product_label_evidence(product_id, observed_at desc)
  where verified;

-- Single-row publisher lock establishes commit-ordered epochs without sequence gaps.
-- Backend MUST lock this row FOR UPDATE and publish all changes in the same transaction.
create table public.recipe_catalog_control (
  singleton boolean primary key default true check (singleton = true),
  epoch bigint not null default 0 check (epoch >= 0),
  updated_at timestamptz not null default now()
);
insert into public.recipe_catalog_control (singleton, epoch) values (true, 0);

-- Version changes and tombstones, durable for Room catch-up after days offline.
create table public.recipe_catalog_changes (
  epoch bigint not null check (epoch > 0),
  recipe_id uuid not null references public.recipes(id) on delete restrict,
  recipe_version_id uuid,
  action text not null check (action in ('upsert','delete')),
  created_at timestamptz not null default now(),
  primary key (epoch, recipe_id),
  foreign key (recipe_id, recipe_version_id) references public.recipe_versions(recipe_id,id),
  constraint recipe_change_version check (
    (action = 'upsert' and recipe_version_id is not null)
    or (action = 'delete' and recipe_version_id is null))
);
create index recipe_catalog_changes_recipe_idx on public.recipe_catalog_changes(recipe_id, epoch desc);

-- Lock published versions and their components against accidental edits.
create function public.recipe_guard_published_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.published_at is not null then
    raise exception 'published recipe versions are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger recipe_versions_immutable before update or delete on public.recipe_versions
  for each row execute function public.recipe_guard_published_version();

create function public.recipe_guard_published_parts() returns trigger
language plpgsql set search_path = '' as $$
declare version_id uuid;
begin
  if tg_op = 'DELETE' then version_id := old.recipe_version_id;
  else version_id := new.recipe_version_id; end if;
  if exists(select 1 from public.recipe_versions where id = version_id and published_at is not null) then
    raise exception 'published recipe components are immutable';
  end if;
  if tg_op = 'UPDATE' and new.recipe_version_id is distinct from old.recipe_version_id then
    if exists(select 1 from public.recipe_versions
              where id = old.recipe_version_id and published_at is not null) then
      raise exception 'published recipe components are immutable';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger recipe_ingredients_immutable before insert or update or delete on public.recipe_ingredients
  for each row execute function public.recipe_guard_published_parts();
create trigger recipe_steps_immutable before insert or update or delete on public.recipe_steps
  for each row execute function public.recipe_guard_published_parts();
create trigger recipe_nutrition_immutable before insert or update or delete on public.recipe_nutrition
  for each row execute function public.recipe_guard_published_parts();

create function public.recipe_measure_base_unit_guard() returns trigger
language plpgsql set search_path = '' as $$
declare expected text;
begin
  select i.base_unit into expected from public.ingredients i where i.id = new.ingredient_id;
  if expected is null or new.base_unit <> expected then
    raise exception 'conversion base_unit must match the canonical ingredient base_unit';
  end if;
  return new;
end;
$$;
create trigger recipe_measure_check before insert or update on public.ingredient_measure_conversions
  for each row execute function public.recipe_measure_base_unit_guard();

-- Explicit Data API grants (auto exposure was disabled for new tables in 2026).
-- Authenticated users may read only published recipes and verified conversions.
alter table public.recipes enable row level security;
alter table public.recipe_versions enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_steps enable row level security;
alter table public.recipe_nutrition enable row level security;
alter table public.ingredient_measure_conversions enable row level security;
alter table public.product_ingredient_match_candidates enable row level security;
alter table public.recipe_catalog_control enable row level security;
alter table public.recipe_catalog_changes enable row level security;

revoke all on public.recipes, public.recipe_versions, public.recipe_ingredients,
  public.recipe_steps, public.recipe_nutrition, public.ingredient_measure_conversions,
  public.product_ingredient_match_candidates, public.recipe_catalog_control,
  public.recipe_catalog_changes from public, anon, authenticated;
grant select on public.recipes, public.recipe_versions, public.recipe_ingredients,
  public.recipe_steps, public.recipe_nutrition, public.ingredient_measure_conversions,
  public.recipe_catalog_control, public.recipe_catalog_changes to authenticated;
grant all on public.recipes, public.recipe_versions, public.recipe_ingredients,
  public.recipe_steps, public.recipe_nutrition, public.ingredient_measure_conversions,
  public.product_ingredient_match_candidates, public.recipe_catalog_control,
  public.recipe_catalog_changes to service_role;

create policy recipes_published_read on public.recipes for select to authenticated using (
  exists (select 1 from public.recipe_versions rv where rv.recipe_id = id and rv.published_at is not null)
);
create policy recipe_versions_published_read on public.recipe_versions for select to authenticated
  using (published_at is not null);
create policy recipe_ingredients_published_read on public.recipe_ingredients for select to authenticated
  using (exists (select 1 from public.recipe_versions rv
    where rv.id = recipe_version_id and rv.published_at is not null));
create policy recipe_steps_published_read on public.recipe_steps for select to authenticated
  using (exists (select 1 from public.recipe_versions rv
    where rv.id = recipe_version_id and rv.published_at is not null));
create policy recipe_nutrition_published_read on public.recipe_nutrition for select to authenticated
  using (exists (select 1 from public.recipe_versions rv
    where rv.id = recipe_version_id and rv.published_at is not null));
create policy recipe_conversions_verified_read on public.ingredient_measure_conversions
  for select to authenticated using (verified);
create policy recipe_catalog_control_read on public.recipe_catalog_control
  for select to authenticated using (true);
create policy recipe_catalog_changes_read on public.recipe_catalog_changes
  for select to authenticated using (true);

-- Keep publisher/validation functions off the Data API until a reviewed backend RPC exists.
revoke execute on function public.recipe_guard_published_version() from public, anon, authenticated;
revoke execute on function public.recipe_guard_published_parts() from public, anon, authenticated;
revoke execute on function public.recipe_measure_base_unit_guard() from public, anon, authenticated;

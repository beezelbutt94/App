-- Recipe catalog v2: reviewed publication and commit-ordered tombstones.
-- This migration is intentionally stacked on recipe_catalog_v1 (PR #120).
-- Invoker-only operations, callable by service_role from trusted backend tooling.

create table public.recipe_version_approvals (
  recipe_version_id uuid primary key references public.recipe_versions(id) on delete restrict,
  reviewed_by uuid not null references public.profiles(id) on delete restrict,
  approved_at timestamptz not null default now(),
  nutrition_checked boolean not null,
  allergen_text_checked boolean not null,
  quantity_checked boolean not null,
  bilingual_steps_checked boolean not null,
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object' and octet_length(evidence::text) <= 8192),
  constraint all_recipe_checks_passed check (
    nutrition_checked and allergen_text_checked and quantity_checked and bilingual_steps_checked
  ),
  constraint reviewer_evidence_present check (jsonb_object_length(evidence) > 0)
);
alter table public.recipe_version_approvals enable row level security;
revoke all on public.recipe_version_approvals from public, anon, authenticated;
grant select, insert on public.recipe_version_approvals to service_role;

-- A review freezes the complete draft, so the reviewed version cannot change underneath approval.
create function public.recipe_guard_approved_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and exists(
    select 1 from public.recipe_version_approvals a where a.recipe_version_id = old.id
  ) then
    raise exception 'approved recipe versions cannot be deleted';
  end if;
  if tg_op = 'UPDATE'
    and exists (select 1 from public.recipe_version_approvals a where a.recipe_version_id = old.id)
    and (to_jsonb(new) - 'published_at') is distinct from (to_jsonb(old) - 'published_at')
  then
    raise exception 'approved recipe version metadata is frozen';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger recipe_approved_version_guard
  before update or delete on public.recipe_versions
  for each row execute function public.recipe_guard_approved_version();

create function public.recipe_guard_approved_parts() returns trigger
language plpgsql set search_path = '' as $$
declare version_id uuid;
begin
  if tg_op = 'DELETE' then version_id := old.recipe_version_id;
  else version_id := new.recipe_version_id; end if;
  if exists (select 1 from public.recipe_version_approvals a where a.recipe_version_id = version_id) then
    raise exception 'approved recipe parts cannot be modified';
  end if;
  if tg_op = 'UPDATE' and new.recipe_version_id is distinct from old.recipe_version_id
    and exists (select 1 from public.recipe_version_approvals a where a.recipe_version_id = old.recipe_version_id)
  then
    raise exception 'approved recipe parts cannot be moved';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger recipe_approved_ingredients_guard
  before insert or update or delete on public.recipe_ingredients
  for each row execute function public.recipe_guard_approved_parts();
create trigger recipe_approved_steps_guard
  before insert or update or delete on public.recipe_steps
  for each row execute function public.recipe_guard_approved_parts();
create trigger recipe_approved_nutrition_guard
  before insert or update or delete on public.recipe_nutrition
  for each row execute function public.recipe_guard_approved_parts();

-- A single SQL function runs inside one DB transaction and locks the epoch row.
-- It never uses SECURITY DEFINER or grants to public API clients.
create function public.recipe_publish_reviewed_version(p_version_id uuid)
returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_epoch bigint;
  v_recipe uuid;
  v_number int;
begin
  select c.epoch into v_epoch
  from public.recipe_catalog_control c
  where c.singleton = true for update;
  if not found then raise exception 'catalog epoch control is missing'; end if;

  select rv.recipe_id, rv.version_no into v_recipe, v_number
  from public.recipe_versions rv
  where rv.id = p_version_id and rv.published_at is null for update;
  if not found then raise exception 'recipe version is missing or already published'; end if;

  if not exists (
    select 1 from public.recipe_version_approvals a
    join public.app_admins ad on ad.user_id = a.reviewed_by
    where a.recipe_version_id = p_version_id
      and a.nutrition_checked and a.allergen_text_checked
      and a.quantity_checked and a.bilingual_steps_checked
  ) then
    raise exception 'current administrator review approval is required';
  end if;

  if exists (
    select 1 from public.recipe_versions prev
    where prev.recipe_id = v_recipe and prev.published_at is not null
      and prev.version_no >= v_number
  ) then
    raise exception 'published recipe version must increase monotonically';
  end if;

  update public.recipe_versions set published_at = now() where id = p_version_id;
  v_epoch := v_epoch + 1;
  insert into public.recipe_catalog_changes(epoch, recipe_id, recipe_version_id, action)
  values (v_epoch, v_recipe, p_version_id, 'upsert');
  update public.recipe_catalog_control
  set epoch = v_epoch, updated_at = now() where singleton = true;
  return v_epoch;
end;
$$;

-- Retire only the *active selection*; keep immutable versions available for old cached menu snapshots.
create function public.recipe_retire(p_recipe_id uuid, p_reason text)
returns bigint
language plpgsql security invoker set search_path = '' as $$
declare v_epoch bigint;
begin
  if p_reason is null or char_length(trim(p_reason)) < 8 or char_length(p_reason) > 1024 then
    raise exception 'auditable retirement reason is required';
  end if;
  select epoch into v_epoch from public.recipe_catalog_control where singleton = true for update;
  if not found then raise exception 'catalog epoch control is missing'; end if;
  if not exists (
    select 1 from public.recipe_catalog_changes c
    where c.recipe_id = p_recipe_id and c.action = 'upsert'
      and not exists (
        select 1 from public.recipe_catalog_changes newer
        where newer.recipe_id = c.recipe_id and newer.epoch > c.epoch
      )
  ) then
    raise exception 'recipe has no active published version';
  end if;
  v_epoch := v_epoch + 1;
  insert into public.recipe_catalog_changes(epoch,recipe_id,recipe_version_id,action)
    values (v_epoch,p_recipe_id,null,'delete');
  update public.recipe_catalog_control set epoch = v_epoch, updated_at = now()
    where singleton = true;
  return v_epoch;
end;
$$;

revoke execute on function public.recipe_guard_approved_version() from public, anon, authenticated;
revoke execute on function public.recipe_guard_approved_parts() from public, anon, authenticated;
revoke execute on function public.recipe_publish_reviewed_version(uuid) from public, anon, authenticated;
revoke execute on function public.recipe_retire(uuid,text) from public, anon, authenticated;
grant execute on function public.recipe_publish_reviewed_version(uuid) to service_role;
grant execute on function public.recipe_retire(uuid,text) to service_role;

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
  constraint reviewer_evidence_present check (evidence <> '{}'::jsonb)
);
alter table public.recipe_version_approvals enable row level security;
revoke all on public.recipe_version_approvals from public, anon, authenticated;
grant select, insert on public.recipe_version_approvals to service_role;

-- A publish event must be written in the SAME SQL transaction as the transition
-- from draft to published. A service-role direct UPDATE without a fresh event fails.
alter table public.recipe_catalog_changes
  add column publication_xid bigint not null default txid_current();

-- Prevent premature approvals that would permanently freeze an incomplete draft.
-- Reviewer must be a currently authorized app admin; macro verification is independent
-- from the importer's calculated-but-unverified nutritional snapshot.
create function public.recipe_guard_approval_ready() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.app_admins ad where ad.user_id = new.reviewed_by) then
    raise exception 'recipe approval requires a current administrator';
  end if;
  if not exists (select 1 from public.recipe_versions rv
                 where rv.id = new.recipe_version_id and rv.published_at is null) then
    raise exception 'recipe approval requires an unpublished draft';
  end if;
  if not exists (select 1 from public.recipe_ingredients ri
                 where ri.recipe_version_id = new.recipe_version_id)
     or not exists (select 1 from public.recipe_steps rs
                    where rs.recipe_version_id = new.recipe_version_id)
     or not exists (select 1 from public.recipe_nutrition rn
                    where rn.recipe_version_id = new.recipe_version_id
                      and rn.complete and rn.verified) then
    raise exception 'recipe approval requires verified nutrition, ingredients and steps';
  end if;
  if exists (
    select 1 from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    where ri.recipe_version_id = new.recipe_version_id and not (
      (ri.unit='g' and i.base_unit='kg')
      or (ri.unit='ml' and i.base_unit='l')
      or (ri.unit='pc' and i.base_unit='pc')
      or (ri.unit in ('tbsp','tsp') and exists (
        select 1 from public.ingredient_measure_conversions mc
        where mc.ingredient_id=ri.ingredient_id and mc.from_unit=ri.unit
          and mc.base_unit=i.base_unit and mc.verified
      ))
    )
  ) then
    raise exception 'recipe approval requires verified and compatible measurement units';
  end if;
  return new;
end;
$$;
create trigger recipe_require_reviewable_draft
  before insert on public.recipe_version_approvals
  for each row execute function public.recipe_guard_approval_ready();

-- A review freezes the complete draft, so the reviewed version cannot change underneath approval.
create function public.recipe_guard_approved_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and exists(
    select 1 from public.recipe_version_approvals a where a.recipe_version_id = old.id
  ) then
    raise exception 'approved recipe versions cannot be deleted';
  end if;
  if tg_op = 'UPDATE' and old.published_at is null and new.published_at is not null
     and not exists (
       select 1 from public.recipe_catalog_changes c
       where c.recipe_id = old.recipe_id
         and c.recipe_version_id = old.id
         and c.action = 'upsert'
         and c.publication_xid = txid_current()
     ) then
    raise exception 'publish requires an upsert event in this transaction';
  end if;
  if tg_op = 'UPDATE' and old.published_at is null and new.published_at is not null
     and not exists (
       select 1 from public.recipe_version_approvals a
       join public.app_admins adm on adm.user_id = a.reviewed_by
       where a.recipe_version_id = old.id and a.nutrition_checked and a.allergen_text_checked
         and a.quantity_checked and a.bilingual_steps_checked
     )
  then
    raise exception 'administrator recipe approval required for direct publication';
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

-- Retirements require traceable operator approval and remain hidden from public clients.
create table public.recipe_catalog_retirements (
  epoch bigint not null,
  recipe_id uuid not null,
  reviewed_by uuid not null references public.profiles(id) on delete restrict,
  reason text not null check (char_length(trim(reason)) between 8 and 1024),
  recorded_at timestamptz not null default now(),
  primary key (epoch, recipe_id),
  foreign key (epoch,recipe_id) references public.recipe_catalog_changes(epoch,recipe_id) on delete restrict
);
alter table public.recipe_catalog_retirements enable row level security;
revoke all on public.recipe_catalog_retirements from public, anon, authenticated;
grant select, insert on public.recipe_catalog_retirements to service_role;

-- Catalog epochs and immutable versions must never lose their append-only audit events.
create function public.recipe_guard_catalog_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'catalog change events are append-only';
end;
$$;
create trigger recipe_catalog_changes_append_only
  before update or delete on public.recipe_catalog_changes
  for each row execute function public.recipe_guard_catalog_event();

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

  -- Reserve the event before publication: the AFTER COMMIT delta is atomic with
  -- the version transition, and a standalone direct UPDATE cannot bypass the feed.
  v_epoch := v_epoch + 1;
  insert into public.recipe_catalog_changes(epoch, recipe_id, recipe_version_id, action)
  values (v_epoch, v_recipe, p_version_id, 'upsert');
  update public.recipe_versions set published_at = now() where id = p_version_id;
  update public.recipe_catalog_control
  set epoch = v_epoch, updated_at = now() where singleton = true;
  return v_epoch;
end;
$$;

-- Retire only the *active selection*; keep immutable versions available for old cached menu snapshots.
create function public.recipe_retire(p_recipe_id uuid, p_reviewer_id uuid, p_reason text)
returns bigint
language plpgsql security invoker set search_path = '' as $$
declare v_epoch bigint;
begin
  if p_reason is null or char_length(trim(p_reason)) < 8 or char_length(p_reason) > 1024 then
    raise exception 'auditable retirement reason is required';
  end if;
  if not exists (select 1 from public.app_admins a where a.user_id = p_reviewer_id) then
    raise exception 'active administrator review is required for retirement';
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
  insert into public.recipe_catalog_retirements(epoch,recipe_id,reviewed_by,reason)
    values (v_epoch,p_recipe_id,p_reviewer_id,p_reason);
  update public.recipe_catalog_control set epoch = v_epoch, updated_at = now()
    where singleton = true;
  return v_epoch;
end;
$$;

revoke execute on function public.recipe_guard_approved_version() from public, anon, authenticated;
revoke execute on function public.recipe_guard_approval_ready() from public, anon, authenticated;
revoke execute on function public.recipe_guard_approved_parts() from public, anon, authenticated;
revoke execute on function public.recipe_publish_reviewed_version(uuid) from public, anon, authenticated;
revoke execute on function public.recipe_retire(uuid,uuid,text) from public, anon, authenticated;
revoke execute on function public.recipe_guard_catalog_event() from public, anon, authenticated;
grant execute on function public.recipe_publish_reviewed_version(uuid) to service_role;
grant execute on function public.recipe_retire(uuid,uuid,text) to service_role;

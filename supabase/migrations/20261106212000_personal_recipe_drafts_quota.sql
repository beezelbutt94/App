-- Private, user-owned drafts of imported or hand-written recipes.
-- These are NOT verified recipes and are not eligible for menu swaps or automatic publication.
create table if not exists public.personal_recipe_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 240),
  source_url text check (source_url is null or
    (source_url ~ '^https://[^[:space:]]+$' and char_length(source_url) <= 2048)),
  notes text not null default '' check (char_length(notes) <= 8000),
  ingredients_text text not null default '' check (char_length(ingredients_text) <= 12000),
  instructions_text text not null default '' check (char_length(instructions_text) <= 12000),
  status text not null default 'needs_review' check (status in ('needs_review','reviewed','archived')),
  allergy_verification text not null default 'unverified' check (allergy_verification = 'unverified'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists personal_recipe_drafts_owner_idx on public.personal_recipe_drafts(owner_id,created_at desc);

-- Enforce 200 per-owner private drafts in the database, not merely the website.
-- The per-owner transaction lock serializes competing direct authenticated inserts.
create or replace function public.enforce_personal_recipe_draft_quota()
returns trigger language plpgsql security definer set search_path = '' as $quota$
begin
  -- The trigger is SECURITY DEFINER and runs before INSERT RLS. If we count
  -- first, an authenticated caller can infer another household's quota
  -- from the distinct quota-exceeded error even though its INSERT is denied.
  -- Reject mismatched owner_ids *before* locking or touching private rows.
  -- Service-role ingestion is still subject to the 200-draft limit.
  if (new.owner_id is distinct from (select auth.uid()))
     and (
       (select auth.uid()) is not null
       or pg_catalog.current_setting('request.jwt.claim.role', true) = 'authenticated'
       or (
         nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb
           ->> 'role'
       ) = 'authenticated'
     ) then
    raise exception 'personal_recipe_draft_owner_forbidden'
      using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.owner_id::text, 27017));
  if (select count(*) from public.personal_recipe_drafts
      where owner_id = new.owner_id) >= 200 then
    raise exception 'personal_recipe_draft_quota_exceeded' using errcode = '23514';
  end if;
  return new;
end;
$quota$;
revoke all on function public.enforce_personal_recipe_draft_quota()
  from public, anon, authenticated;
drop trigger if exists personal_recipe_drafts_before_insert_quota on public.personal_recipe_drafts;
create trigger personal_recipe_drafts_before_insert_quota
  before insert on public.personal_recipe_drafts
  for each row execute function public.enforce_personal_recipe_draft_quota();

alter table public.personal_recipe_drafts enable row level security;
revoke all on public.personal_recipe_drafts from public,anon,authenticated;
grant select,insert,delete on public.personal_recipe_drafts to authenticated;
grant update (title,source_url,notes,ingredients_text,instructions_text,updated_at) on public.personal_recipe_drafts to authenticated;
drop policy if exists personal_recipe_drafts_select_own on public.personal_recipe_drafts;
create policy personal_recipe_drafts_select_own on public.personal_recipe_drafts
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists personal_recipe_drafts_insert_own on public.personal_recipe_drafts;
create policy personal_recipe_drafts_insert_own on public.personal_recipe_drafts
  for insert to authenticated with check (
    owner_id = (select auth.uid()) and status='needs_review' and allergy_verification='unverified');
drop policy if exists personal_recipe_drafts_update_own on public.personal_recipe_drafts;
create policy personal_recipe_drafts_update_own on public.personal_recipe_drafts
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and status='needs_review' and allergy_verification='unverified');
drop policy if exists personal_recipe_drafts_delete_own on public.personal_recipe_drafts;
create policy personal_recipe_drafts_delete_own on public.personal_recipe_drafts
  for delete to authenticated using (owner_id = (select auth.uid()));
comment on table public.personal_recipe_drafts is
  'Private user drafts only; imported allergens, units and nutrients remain unverified, never auto-eligible for menu swaps.';

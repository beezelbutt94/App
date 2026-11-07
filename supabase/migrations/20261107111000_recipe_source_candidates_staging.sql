-- MenuMag and other authorized Bulgarian recipe sources: private intake queue.
-- Separate from immutable published catalog, for safely staging work before catalog migration.
create table if not exists public.recipe_source_candidates (
  source_url text primary key check (source_url ~ '^https://[^[:space:]]+$' and char_length(source_url) <= 2048),
  source_name text not null check (char_length(source_name) between 2 and 100),
  title_bg text not null check (char_length(title_bg) between 2 and 240),
  source_section_bg text not null default '',
  source_cuisine_tags text[] not null default '{}',
  operational_tags text[] not null default '{}',
  servings_source integer check (servings_source between 1 and 100),
  ingredient_lines_for_review jsonb not null default '[]'::jsonb
    check (jsonb_typeof(ingredient_lines_for_review)='array' and octet_length(ingredient_lines_for_review::text) < 24000),
  status text not null default 'needs_review' check (status in ('needs_review','rejected','normalized','imported')),
  attribution_url text not null check (attribution_url ~ '^https://'),
  attribution_required boolean not null default true,
  is_published boolean not null default false check (is_published = false),
  discovered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recipe_source_candidates_status_idx on public.recipe_source_candidates(status,discovered_at desc);
create index if not exists recipe_source_candidates_tags_gin on public.recipe_source_candidates using gin(operational_tags);
alter table public.recipe_source_candidates enable row level security;
revoke all on public.recipe_source_candidates from public,anon,authenticated;
-- No anon/auth policies or grants, service-role/admin-only via trusted backend.
comment on table public.recipe_source_candidates is
'Private source metadata staging ONLY. No user access, no menu eligibility, no verified nutrition or allergen claims.';

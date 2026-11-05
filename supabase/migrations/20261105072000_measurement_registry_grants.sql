-- Tighten the effective privileges after the original migration.
-- Some projects grant table SELECT to PUBLIC by default; a TO authenticated RLS
-- policy limits rows, but direct SQL GRANT hygiene must be explicit as well.
revoke all on table public.measurement_conversions from public, anon;
grant select on table public.measurement_conversions to authenticated;
-- Never permit client writes to verified quantity/conversion evidence.
revoke insert, update, delete, truncate, references, trigger
  on table public.measurement_conversions from authenticated;

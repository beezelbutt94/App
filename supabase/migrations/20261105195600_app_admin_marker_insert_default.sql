-- The original owner-marker migration backfilled existing rows and enforced NOT NULL.
-- Existing tests and legacy privileged owner workflows may still INSERT app_admins(user_id).
-- New rows must receive their own distinct marker, without turning it into an auth secret.
ALTER TABLE public.app_admins
  ALTER COLUMN staff_marker SET DEFAULT (
    'KYM-STAFF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
  );

-- Recovered from production's migration ledger (version 20261105175439, read on 12 December 2026): production ran
-- the statements below on 5 November; this file had been missing from the repository, so a clean replay differed.
-- Every row in public.app_admins needs a staff_marker from here on: there is no default.
-- Non-authenticating audit identifier only. Existing auth, RLS and grants remain unchanged.
ALTER TABLE public.app_admins ADD COLUMN IF NOT EXISTS staff_marker text;
UPDATE public.app_admins SET staff_marker = 'KYM-OWN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)) WHERE staff_marker IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS app_admins_staff_marker_unique ON public.app_admins(staff_marker);
ALTER TABLE public.app_admins ALTER COLUMN staff_marker SET NOT NULL;
COMMENT ON COLUMN public.app_admins.staff_marker IS 'Non-secret, owner-visible audit marker; never use as an authentication token or access-control decision.';

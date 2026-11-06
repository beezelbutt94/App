-- A signed JWT may survive logout for part of its expiry. Privileged pages must check
-- its session against current auth.sessions on every request, not merely decode aal2.
CREATE OR REPLACE FUNCTION public.staff_session_live()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.sessions session
    JOIN auth.users person ON person.id = session.user_id
    JOIN public.staff_access staff ON staff.user_id = session.user_id
    WHERE session.user_id = (SELECT auth.uid())
      AND session.id = CASE
        WHEN (SELECT auth.jwt()->>'session_id') ~
          '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        THEN (SELECT auth.jwt()->>'session_id')::uuid
        ELSE NULL::uuid END
      AND (session.not_after IS NULL OR session.not_after > now())
      AND person.email_confirmed_at IS NOT NULL
      AND (person.banned_until IS NULL OR person.banned_until <= now())
      AND staff.active AND staff.revoked_at IS NULL
      AND (SELECT auth.jwt()->>'aal') = 'aal2'
  );
$$;
REVOKE ALL ON FUNCTION public.staff_session_live() FROM PUBLIC, anon, authenticated;
-- This returns only one boolean for the caller's own session, never raw auth.sessions rows.
GRANT EXECUTE ON FUNCTION public.staff_session_live() TO authenticated;

-- Current-session verification for staff; plain Postgres Supabase auth fixtures.
DO $$ BEGIN
  IF has_function_privilege('anon','public.staff_session_live()','execute')
    OR NOT has_function_privilege('authenticated','public.staff_session_live()','execute') THEN
    RAISE EXCEPTION 'staff session check has incorrect API grants';
  END IF;
END $$;
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
  ('00000000-0000-4000-8000-00000000b901','staff-session-test@example.invalid',now())
ON CONFLICT DO NOTHING;
INSERT INTO public.profiles(id) VALUES('00000000-0000-4000-8000-00000000b901')
ON CONFLICT DO NOTHING;
INSERT INTO public.staff_access(user_id,staff_marker,role,permissions,active)
VALUES('00000000-0000-4000-8000-00000000b901',
  'KYM-STAFF-0123456789ABCDEF','moderator',ARRAY['dashboard.read']::text[],true);
INSERT INTO auth.sessions(id,user_id,not_after) VALUES
  ('00000000-0000-4000-8000-00000000b902','00000000-0000-4000-8000-00000000b901',now()+interval '1 hour');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000b901',true);
SELECT set_config('request.jwt.claims','{"session_id":"00000000-0000-4000-8000-00000000b902","aal":"aal2"}',true);
DO $$ BEGIN
  IF NOT public.staff_session_live() THEN
    RAISE EXCEPTION 'active staff session refused';
  END IF;
END $$;
-- MFA cannot be bypassed by a still-live session.
SELECT set_config('request.jwt.claims',
 '{"session_id":"00000000-0000-4000-8000-00000000b902","aal":"aal1"}',true);
DO $$ BEGIN
  IF public.staff_session_live() THEN
    RAISE EXCEPTION 'AAL1 bypassed owner/staff MFA';
  END IF;
END $$;
-- A malformed session claim must fail closed, not throw a SQL cast error.
SELECT set_config('request.jwt.claims',
 '{"session_id":"malformed","aal":"aal2"}',true);
DO $$ BEGIN
  IF public.staff_session_live() THEN
    RAISE EXCEPTION 'Malformed session claim authorized';
  END IF;
END $$;
SELECT set_config('request.jwt.claims',
 '{"session_id":"00000000-0000-4000-8000-00000000b902","aal":"aal2"}',true);
RESET ROLE;

UPDATE auth.sessions SET not_after=now()-interval '1 minute'
  WHERE id='00000000-0000-4000-8000-00000000b902';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF public.staff_session_live() THEN
    RAISE EXCEPTION 'expired staff session incorrectly allowed';
  END IF;
END $$;
RESET ROLE;

UPDATE auth.sessions SET not_after=now()+interval '1 hour'
  WHERE id='00000000-0000-4000-8000-00000000b902';
UPDATE public.staff_access SET active=false, revoked_at=now()
  WHERE user_id='00000000-0000-4000-8000-00000000b901';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF public.staff_session_live() THEN
    RAISE EXCEPTION 'revoked staff grant incorrectly allowed';
  END IF;
END $$;
RESET ROLE;

UPDATE public.staff_access SET active=true, revoked_at=NULL
  WHERE user_id='00000000-0000-4000-8000-00000000b901';
DELETE FROM auth.sessions WHERE id='00000000-0000-4000-8000-00000000b902';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF public.staff_session_live() THEN
    RAISE EXCEPTION 'signed-out staff session incorrectly allowed';
  END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'staff current-session enforcement: ok';

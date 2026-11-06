-- Owner Premium entitlement contract; integration fixtures are rolled back.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE c.relname='manual_premium_access' AND n.nspname='public' AND c.relrowsecurity) THEN
    RAISE EXCEPTION 'RLS missing for manual Premium entitlements';
  END IF;
  IF has_table_privilege('anon','public.manual_premium_access','select')
    OR has_table_privilege('authenticated','public.manual_premium_access','select')
    OR has_table_privilege('anon','public.manual_premium_audit','insert')
    OR has_table_privilege('authenticated','public.manual_premium_audit','update')
    OR has_function_privilege('anon','public.owner_manage_premium(text,text,integer,text)','execute') THEN
    RAISE EXCEPTION 'Manual Premium entitlement data is exposed to public clients';
  END IF;
  IF NOT has_function_privilege('authenticated','public.owner_manage_premium(text,text,integer,text)','execute') THEN
    RAISE EXCEPTION 'Privileged owner RPC cannot be invoked under session-bound authentication';
  END IF;
END $$;

BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-00000000a811','premium-test-owner@example.invalid'),
 ('00000000-0000-4000-8000-00000000a812','premium-test-user@example.invalid')
ON CONFLICT DO NOTHING;
INSERT INTO public.profiles(id) VALUES
 ('00000000-0000-4000-8000-00000000a811'),
 ('00000000-0000-4000-8000-00000000a812')
ON CONFLICT DO NOTHING;
INSERT INTO public.manual_premium_access(user_id,expires_at,reason,granted_by)
VALUES('00000000-0000-4000-8000-00000000a812',now()+interval '7 days',
  'A verified customer support compensation','00000000-0000-4000-8000-00000000a811');
DO $$ BEGIN
  IF NOT public.has_active_subscription('00000000-0000-4000-8000-00000000a812') THEN
    RAISE EXCEPTION 'Active manual Premium entitlement ignored';
  END IF;
END $$;
UPDATE public.manual_premium_access SET revoked_at=now()
  WHERE user_id='00000000-0000-4000-8000-00000000a812';
DO $$ BEGIN
  IF public.has_active_subscription('00000000-0000-4000-8000-00000000a812') THEN
    RAISE EXCEPTION 'Revoked manual Premium entitlement still active';
  END IF;
END $$;
UPDATE public.manual_premium_access SET granted_at=now()-interval '10 days',
  expires_at=now()-interval '1 day',revoked_at=NULL
  WHERE user_id='00000000-0000-4000-8000-00000000a812';
DO $$ BEGIN
  IF public.has_active_subscription('00000000-0000-4000-8000-00000000a812') THEN
    RAISE EXCEPTION 'Expired manual Premium entitlement still active';
  END IF;
END $$;
INSERT INTO public.manual_premium_audit(actor_id,target_id,operation,new_expiry,reason)
VALUES('00000000-0000-4000-8000-00000000a811','00000000-0000-4000-8000-00000000a812',
  'grant',now()+interval '7 days','A verified customer support compensation');
DO $$ BEGIN
  BEGIN
    UPDATE public.manual_premium_audit SET reason='Changed historical reason';
    RAISE EXCEPTION 'Premium audit event was mutable';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Premium audit event was mutable' THEN RAISE; END IF;
  END;
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.owner_manage_premium('premium-test-user@example.invalid','grant',7,
      'Attempt without a live MFA session');
    RAISE EXCEPTION 'Anonymous entitlement operation was accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'manual Premium entitlements: ok';

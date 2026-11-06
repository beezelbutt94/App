-- Owner-created complimentary Premium access. NEVER insert fake Stripe subscriptions.
-- Requires staff_access + staff_can() from the preceding staff-RBAC migration.
CREATE TABLE public.manual_premium_access (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 240),
  granted_by uuid NOT NULL REFERENCES public.profiles(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK (expires_at > granted_at)
);
ALTER TABLE public.manual_premium_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.manual_premium_access FROM PUBLIC, anon, authenticated;

CREATE TABLE public.manual_premium_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  target_id uuid NOT NULL REFERENCES public.profiles(id),
  operation text NOT NULL CHECK (operation IN ('grant','revoke')),
  prior_expiry timestamptz,
  new_expiry timestamptz,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 240),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.manual_premium_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.manual_premium_audit FROM PUBLIC, anon, authenticated;
CREATE TRIGGER manual_premium_audit_immutable BEFORE UPDATE OR DELETE
  ON public.manual_premium_audit FOR EACH ROW
  EXECUTE FUNCTION public.staff_audit_immutable();

-- Premium access is an entitlement, not billing: Stripe rows are never modified.
-- Existing paid subscribers and the legacy owner grant keep exactly their old behavior.
CREATE OR REPLACE FUNCTION public.has_active_subscription(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_app_admin(uid)
    OR EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id=uid
      AND s.status IN ('active','trialing')
      AND (s.current_period_end IS NULL OR s.current_period_end > now()))
    OR EXISTS (SELECT 1 FROM public.manual_premium_access g WHERE g.user_id=uid
      AND g.revoked_at IS NULL AND g.expires_at > now());
$$;

-- No staff member may impersonate an owner based on marker, email or client metadata.
-- Require live session, verified AAL2, private owner grant and confirmed non-banned user.
CREATE OR REPLACE FUNCTION public.owner_manage_premium(
  p_email text, p_operation text, p_days integer, p_reason text
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_target uuid;
  v_prior timestamptz;
  v_existing_revoked timestamptz;
  v_after timestamptz;
  v_reason text := trim(coalesce(p_reason,''));
BEGIN
  IF v_actor IS NULL OR NOT public.staff_can('billing.grant')
    OR NOT public.board_dashboard_session_live(
      v_actor, NULLIF((SELECT auth.jwt()->>'session_id'),'')::uuid)
    OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=v_actor
      AND u.email_confirmed_at IS NOT NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now())) THEN
    RAISE EXCEPTION 'owner authorization required' USING ERRCODE='42501';
  END IF;
  IF p_operation IS NULL OR p_operation NOT IN ('grant','revoke') OR p_email IS NULL OR
     length(trim(p_email)) < 5 OR length(trim(p_email)) > 254 OR
     length(v_reason) NOT BETWEEN 10 AND 240 OR
     (p_operation='grant' AND (p_days IS NULL OR p_days NOT BETWEEN 1 AND 365)) THEN
    RAISE EXCEPTION 'invalid premium entitlement request' USING ERRCODE='22023';
  END IF;
  SELECT u.id INTO v_target FROM auth.users u
  WHERE lower(u.email)=lower(trim(p_email))
    AND u.email_confirmed_at IS NOT NULL
    AND (u.banned_until IS NULL OR u.banned_until <= now()) LIMIT 1;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'confirmed account not found' USING ERRCODE='22023';
  END IF;

  -- Advisory lock avoids concurrent owner requests overwriting each other's expiry.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_target::text));
  SELECT g.expires_at, g.revoked_at INTO v_prior, v_existing_revoked
    FROM public.manual_premium_access g WHERE g.user_id=v_target FOR UPDATE;

  IF p_operation='grant' THEN
    v_after := least(now()+interval '365 days',
      greatest(now(), CASE WHEN v_existing_revoked IS NULL THEN v_prior ELSE NULL END)
        + make_interval(days => p_days));
    INSERT INTO public.manual_premium_access(user_id,expires_at,reason,granted_by,granted_at,updated_at,revoked_at)
    VALUES (v_target,v_after,v_reason,v_actor,now(),now(),NULL)
    ON CONFLICT (user_id) DO UPDATE SET expires_at=excluded.expires_at,
      reason=excluded.reason,granted_by=excluded.granted_by,
      updated_at=now(),revoked_at=NULL;
  ELSE
    IF v_prior IS NULL OR v_existing_revoked IS NOT NULL THEN
      RAISE EXCEPTION 'no active manual grant to revoke' USING ERRCODE='22023';
    END IF;
    UPDATE public.manual_premium_access SET revoked_at=now(),updated_at=now()
      WHERE user_id=v_target;
    v_after := NULL;
  END IF;
  INSERT INTO public.manual_premium_audit(actor_id,target_id,operation,prior_expiry,new_expiry,reason)
  VALUES(v_actor,v_target,p_operation,v_prior,v_after,v_reason);
  RETURN v_after;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_manage_premium(text,text,integer,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_manage_premium(text,text,integer,text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_list_premium()
RETURNS TABLE(email text, expires_at timestamptz, revoked_at timestamptz,
  reason text, granted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid := (SELECT auth.uid());
BEGIN
  IF v_actor IS NULL OR NOT public.staff_can('billing.grant')
    OR NOT public.board_dashboard_session_live(
      v_actor, NULLIF((SELECT auth.jwt()->>'session_id'),'')::uuid) THEN
    RAISE EXCEPTION 'owner authorization required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT u.email::text, g.expires_at, g.revoked_at,
    g.reason, g.granted_at FROM public.manual_premium_access g
    JOIN auth.users u ON u.id=g.user_id ORDER BY g.updated_at DESC LIMIT 100;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_list_premium() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_list_premium() TO authenticated;

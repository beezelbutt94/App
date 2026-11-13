-- Complimentary Premium access is a founder-granted entitlement, never a fake Stripe payment.
-- Depends on staff_roles_v1. Restricted to the single MFA-confirmed owner.
CREATE TABLE public.complimentary_access_grants (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  granted_by uuid NOT NULL REFERENCES public.profiles(id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz NOT NULL,
  revoked_at timestamptz,
  note text NOT NULL CHECK (char_length(trim(note)) BETWEEN 10 AND 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until > valid_from)
);
ALTER TABLE public.complimentary_access_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.complimentary_access_grants FROM PUBLIC, anon, authenticated;
CREATE TABLE public.complimentary_access_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  actor_marker text NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  event text NOT NULL CHECK (event IN ('grant','revoke')),
  valid_until timestamptz NOT NULL,
  note text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.complimentary_access_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.complimentary_access_audit FROM PUBLIC, anon, authenticated;
CREATE TRIGGER complimentary_audit_immutable BEFORE UPDATE OR DELETE ON public.complimentary_access_audit
FOR EACH ROW EXECUTE FUNCTION public.staff_audit_immutable();

CREATE OR REPLACE FUNCTION public.owner_grant_complimentary_access(
  p_email text, p_days integer, p_note text
) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_owner_marker text;
  v_target uuid;
  v_expiry timestamptz;
BEGIN
  IF public.staff_can('billing.grant') IS NOT TRUE THEN
    RAISE EXCEPTION 'Owner MFA authorization required' USING ERRCODE = '42501';
  END IF;
  SELECT s.staff_marker INTO v_owner_marker FROM public.staff_access s
  WHERE s.user_id = v_actor AND s.role = 'owner' AND s.active AND s.revoked_at IS NULL;
  IF v_owner_marker IS NULL THEN
    RAISE EXCEPTION 'Owner MFA authorization required' USING ERRCODE = '42501';
  END IF;
  IF p_email IS NULL OR p_days IS NULL OR p_days < 1 OR p_days > 365
     OR p_note IS NULL OR char_length(trim(p_note)) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'Invalid complimentary subscription request' USING ERRCODE = '22023';
  END IF;
  SELECT u.id INTO v_target FROM auth.users u
  WHERE lower(u.email) = lower(trim(p_email)) AND u.email_confirmed_at IS NOT NULL
    AND (u.banned_until IS NULL OR u.banned_until < now())
  LIMIT 1;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'Confirmed user not found' USING ERRCODE = '22023';
  END IF;
  v_expiry := now() + make_interval(days => p_days);
  INSERT INTO public.complimentary_access_grants
    (user_id,granted_by,valid_from,valid_until,revoked_at,note)
  VALUES (v_target,v_actor,now(),v_expiry,NULL,trim(p_note))
  ON CONFLICT(user_id) DO UPDATE
    SET granted_by=v_actor,valid_from=now(),valid_until=v_expiry,
        revoked_at=NULL,note=trim(p_note),updated_at=now();
  INSERT INTO public.complimentary_access_audit
    (actor_id,actor_marker,user_id,event,valid_until,note)
  VALUES (v_actor,v_owner_marker,v_target,'grant',v_expiry,trim(p_note));
  RETURN v_expiry;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_grant_complimentary_access(text,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_grant_complimentary_access(text,integer,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_revoke_complimentary_access(p_user uuid,p_note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_marker text;
  v_until timestamptz;
BEGIN
  IF public.staff_can('billing.grant') IS NOT TRUE OR p_user IS NULL
     OR p_note IS NULL OR char_length(trim(p_note)) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'Owner MFA authorization required or invalid request' USING ERRCODE='42501';
  END IF;
  SELECT s.staff_marker INTO v_marker FROM public.staff_access s
  WHERE s.user_id=v_actor AND s.role='owner' AND s.active AND s.revoked_at IS NULL;
  IF v_marker IS NULL THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
  UPDATE public.complimentary_access_grants c
     SET revoked_at=now(),updated_at=now()
  WHERE c.user_id=p_user AND c.revoked_at IS NULL
  RETURNING c.valid_until INTO v_until;
  IF v_until IS NULL THEN RETURN false; END IF;
  INSERT INTO public.complimentary_access_audit
    (actor_id,actor_marker,user_id,event,valid_until,note)
  VALUES(v_actor,v_marker,p_user,'revoke',v_until,trim(p_note));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_revoke_complimentary_access(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_revoke_complimentary_access(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_list_complimentary_access()
RETURNS TABLE(user_id uuid,email text,valid_until timestamptz,revoked_at timestamptz,note text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.staff_can('billing.grant') IS NOT TRUE THEN
    RAISE EXCEPTION 'Owner MFA authorization required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT c.user_id, u.email::text, c.valid_until, c.revoked_at, c.note
  FROM public.complimentary_access_grants c JOIN auth.users u ON u.id=c.user_id
  ORDER BY c.updated_at DESC LIMIT 100;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_list_complimentary_access() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_list_complimentary_access() TO authenticated;

-- Preserve all existing Stripe and owner behavior; only add currently valid complimentary grants.
CREATE OR REPLACE FUNCTION public.has_active_subscription(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_app_admin(uid)
    OR EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.user_id=uid AND s.status IN ('active','trialing')
        AND (s.current_period_end IS NULL OR s.current_period_end > now())
    )
    OR EXISTS (
      SELECT 1 FROM public.complimentary_access_grants c
      WHERE c.user_id=uid AND c.revoked_at IS NULL
        AND c.valid_from <= now() AND c.valid_until > now()
    );
$$;

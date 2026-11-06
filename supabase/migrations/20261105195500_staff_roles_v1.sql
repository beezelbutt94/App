-- Staff authorization v1: private grants + auditable owner-only role changes.
-- Staff markers are PUBLIC IDENTIFIERS, not credentials. Access requires a live, confirmed
-- Supabase session, aal2 MFA, and a matching active server-side role/capability.
CREATE TABLE IF NOT EXISTS public.staff_access (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  staff_marker text NOT NULL UNIQUE DEFAULT (
    'KYM-STAFF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
  ),
  role text NOT NULL CHECK (role IN ('owner', 'administrator', 'moderator', 'support', 'analyst')),
  permissions text[] NOT NULL DEFAULT ARRAY[]::text[],
  active boolean NOT NULL DEFAULT false,
  granted_by uuid REFERENCES public.profiles(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_marker_format CHECK (staff_marker ~ '^KYM-(OWN|STAFF)-[0-9A-F]{16}$'),
  CONSTRAINT staff_grants_active_check CHECK (NOT active OR revoked_at IS NULL),
  CONSTRAINT staff_permissions_role_scope CHECK (
    CASE role
      WHEN 'owner' THEN cardinality(permissions) = 0
      WHEN 'administrator' THEN permissions <@ ARRAY[
        'dashboard.read','users.read','catalog.review','recipes.review',
        'community.moderate','tickets.manage','prices.read','scrapers.read',
        'scrapers.manage','billing.read']::text[]
      WHEN 'moderator' THEN permissions <@ ARRAY['dashboard.read','community.moderate','tickets.manage']::text[]
      WHEN 'support' THEN permissions <@ ARRAY['dashboard.read','users.read','tickets.manage']::text[]
      WHEN 'analyst' THEN permissions <@ ARRAY['dashboard.read','prices.read','scrapers.read','billing.read']::text[]
      ELSE false
    END
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_single_active_owner
  ON public.staff_access ((true)) WHERE role='owner' AND active;
ALTER TABLE public.staff_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_access FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.staff_access IS 'Private operational RBAC. A marker is NEVER sufficient to authenticate or authorize.';
-- Preserve the existing already-approved owner identity and persisted marker.
INSERT INTO public.staff_access(user_id, staff_marker, role, permissions, active, granted_by)
SELECT a.user_id, a.staff_marker, 'owner', ARRAY[]::text[], true, a.user_id
FROM public.app_admins a
JOIN auth.users u ON u.id=a.user_id
WHERE lower(u.email)='bigar1234@gmail.com' AND u.email_confirmed_at IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.staff_access_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  actor_marker text NOT NULL,
  target_id uuid NOT NULL REFERENCES public.profiles(id),
  event_type text NOT NULL CHECK (event_type IN ('grant','change','revoke','restore')),
  previous_role text,
  new_role text,
  current_permissions text[] NOT NULL DEFAULT ARRAY[]::text[],
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_access_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_access_audit FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.staff_audit_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Staff audit events are immutable';
END;
$$;
DROP TRIGGER IF EXISTS staff_audit_protect ON public.staff_access_audit;
CREATE TRIGGER staff_audit_protect BEFORE UPDATE OR DELETE ON public.staff_access_audit
FOR EACH ROW EXECUTE FUNCTION public.staff_audit_immutable();

-- A JWT may remain cryptographically valid after logout. Staff grants require a
-- still-live Supabase Auth session, a confirmed non-banned account, and MFA.
-- The marker is never an authentication factor.
CREATE OR REPLACE FUNCTION public.staff_session_live()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $
  SELECT EXISTS (
    SELECT 1 FROM auth.sessions s
    JOIN auth.users u ON u.id = s.user_id
    WHERE s.user_id = (SELECT auth.uid())
      AND s.id = CASE
        WHEN (SELECT auth.jwt()->>'session_id') ~
          '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}CREATE OR REPLACE FUNCTION public.my_staff_profile()
RETURNS TABLE (staff_marker text, role text, permissions text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.staff_marker, s.role, s.permissions
  FROM public.staff_access s
  WHERE s.user_id = (SELECT auth.uid()) AND s.active AND s.revoked_at IS NULL
    AND (SELECT public.staff_session_live());
$$;
REVOKE ALL ON FUNCTION public.my_staff_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_profile() TO authenticated;

-- Defense in depth for every privileged server action.
CREATE OR REPLACE FUNCTION public.staff_can(p_capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(
    (SELECT (s.role='owner' OR p_capability=ANY(s.permissions))
    FROM public.staff_access s
    WHERE s.user_id=(SELECT auth.uid())
      AND s.active AND s.revoked_at IS NULL
      AND (SELECT public.staff_session_live())
      AND s.staff_marker ~ '^KYM-(OWN|STAFF)-[0-9A-F]{16}$'
      AND p_capability=ANY(ARRAY['dashboard.read','users.read','catalog.review','recipes.review',
       'community.moderate','tickets.manage','prices.read','scrapers.read','scrapers.manage',
       'billing.read','billing.grant','staff.manage','platform.shutdown','platform.restore']::text[])
      AND (SELECT auth.jwt()->>'aal')='aal2'),
    false
  );
$$;
REVOKE ALL ON FUNCTION public.staff_can(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_can(text) TO authenticated;

-- Granting a role or permission is NEVER allowed to non-owners.
-- The database itself checks signed Supabase AAL2 and reads the owner row from private storage.
CREATE OR REPLACE FUNCTION public.owner_manage_staff(
  p_target uuid, p_role text, p_permissions text[], p_active boolean
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_marker text;
  v_allowed text[];
  v_old_role text;
  v_marker text;
BEGIN
  IF v_actor IS NULL OR (SELECT public.staff_session_live()) IS NOT TRUE THEN
    RAISE EXCEPTION 'staff authorization denied' USING ERRCODE='42501';
  END IF;
  SELECT s.staff_marker INTO v_actor_marker FROM public.staff_access s
  WHERE s.user_id=v_actor AND s.role='owner' AND s.active
    AND s.revoked_at IS NULL AND s.staff_marker ~ '^KYM-OWN-[0-9A-F]{16}$';
  IF v_actor_marker IS NULL THEN
    RAISE EXCEPTION 'staff authorization denied' USING ERRCODE='42501';
  END IF;
  IF p_target IS NULL OR p_target = v_actor OR p_role='owner' OR p_active IS NULL OR p_permissions IS NULL THEN
    RAISE EXCEPTION 'invalid staff change' USING ERRCODE='22023';
  END IF;
  v_allowed := CASE p_role
    WHEN 'administrator' THEN ARRAY['dashboard.read','users.read','catalog.review','recipes.review',
      'community.moderate','tickets.manage','prices.read','scrapers.read','scrapers.manage','billing.read']::text[]
    WHEN 'moderator' THEN ARRAY['dashboard.read','community.moderate','tickets.manage']::text[]
    WHEN 'support' THEN ARRAY['dashboard.read','users.read','tickets.manage']::text[]
    WHEN 'analyst' THEN ARRAY['dashboard.read','prices.read','scrapers.read','billing.read']::text[]
    ELSE NULL
  END;
  IF v_allowed IS NULL OR NOT p_permissions <@ v_allowed
    OR cardinality(p_permissions) <> (SELECT count(DISTINCT x) FROM unnest(p_permissions) AS t(x)) THEN
    RAISE EXCEPTION 'invalid staff permissions' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u
    WHERE u.id=p_target AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until < now())) THEN
    RAISE EXCEPTION 'target has no approved confirmed account' USING ERRCODE='22023';
  END IF;
  SELECT s.role INTO v_old_role FROM public.staff_access s WHERE s.user_id=p_target;
  INSERT INTO public.staff_access(user_id,role,permissions,active,granted_by,revoked_at)
  VALUES(p_target,p_role,p_permissions,p_active,v_actor,CASE WHEN p_active THEN NULL ELSE now() END)
  ON CONFLICT (user_id) DO UPDATE SET
    role=excluded.role, permissions=excluded.permissions, active=excluded.active,
    revoked_at=excluded.revoked_at, updated_at=now(), granted_by=v_actor
  RETURNING staff_marker INTO v_marker;
  INSERT INTO public.staff_access_audit(actor_id,actor_marker,target_id,event_type,previous_role,new_role,current_permissions)
  VALUES(v_actor,v_actor_marker,p_target,
    CASE WHEN v_old_role IS NULL THEN 'grant' WHEN p_active THEN 'change' ELSE 'revoke' END,
    v_old_role,p_role,p_permissions);
  RETURN v_marker;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_manage_staff(uuid,text,text[],boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_manage_staff(uuid,text,text[],boolean) TO authenticated;


-- Owner-only directory; no user can enumerate other employees or their markers through public RLS.
CREATE OR REPLACE FUNCTION public.owner_list_staff()
RETURNS TABLE(user_id uuid, email text, staff_marker text, role text, permissions text[], active boolean, granted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR (SELECT public.staff_session_live()) IS NOT TRUE
    OR NOT EXISTS (SELECT 1 FROM public.staff_access s
      WHERE s.user_id=(SELECT auth.uid()) AND s.role='owner' AND s.active
        AND s.revoked_at IS NULL AND s.staff_marker ~ '^KYM-OWN-[0-9A-F]{16}$') THEN
    RAISE EXCEPTION 'owner authorization required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.user_id, u.email::text, s.staff_marker, s.role,
    s.permissions, s.active, s.granted_at
    FROM public.staff_access s JOIN auth.users u ON u.id=s.user_id
    ORDER BY s.granted_at DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_list_staff() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_list_staff() TO authenticated;

-- Lookup is exact-match, only available after owner MFA; never search arbitrary e-mails publicly.
CREATE OR REPLACE FUNCTION public.owner_manage_staff_email(
  p_email text, p_role text, p_permissions text[], p_active boolean
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_target uuid;
BEGIN
  IF (SELECT public.staff_can('staff.manage')) IS NOT TRUE THEN
    RAISE EXCEPTION 'owner authorization required' USING ERRCODE='42501';
  END IF;
  IF p_email IS NULL OR char_length(p_email) > 254 OR char_length(p_email) < 5 THEN
    RAISE EXCEPTION 'invalid account' USING ERRCODE='22023';
  END IF;
  SELECT u.id INTO v_target FROM auth.users u
    WHERE lower(u.email)=lower(trim(p_email)) AND u.email_confirmed_at IS NOT NULL
      AND (u.banned_until IS NULL OR u.banned_until < now())
    LIMIT 1;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'confirmed account not found' USING ERRCODE='22023';
  END IF;
  RETURN public.owner_manage_staff(v_target,p_role,p_permissions,p_active);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_manage_staff_email(text,text,text[],boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_manage_staff_email(text,text,text[],boolean) TO authenticated;


-- Moderation is explicitly granted only to approved, currently active MFA staff.
-- Retain the legacy administrator policies during a staged rollout.
-- PostgreSQL RLS combines the permissive moderator policies with existing public/author policies.
CREATE POLICY forum_posts_staff_moderator_read ON public.forum_posts
FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_posts_staff_moderator_write ON public.forum_posts
FOR UPDATE TO authenticated
USING ((SELECT public.staff_can('community.moderate')))
WITH CHECK ((SELECT public.staff_can('community.moderate')));

CREATE POLICY forum_replies_staff_moderator_read ON public.forum_replies
FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_replies_staff_moderator_write ON public.forum_replies
FOR UPDATE TO authenticated
USING ((SELECT public.staff_can('community.moderate')))
WITH CHECK ((SELECT public.staff_can('community.moderate')));

CREATE POLICY forum_reports_staff_moderator_read ON public.forum_reports
FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_reports_staff_moderator_write ON public.forum_reports
FOR UPDATE TO authenticated
USING ((SELECT public.staff_can('community.moderate')))
WITH CHECK ((SELECT public.staff_can('community.moderate')));

-- Staff moderation events retain the unique non-secret marker for incident attribution.
CREATE TABLE IF NOT EXISTS public.staff_moderation_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  actor_marker text NOT NULL,
  object_kind text NOT NULL CHECK (object_kind IN ('forum_posts','forum_replies','forum_reports')),
  object_id uuid NOT NULL,
  old_status text NOT NULL,
  new_status text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_moderation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_moderation_audit FROM PUBLIC, anon, authenticated;
CREATE TRIGGER staff_moderation_audit_immutable BEFORE UPDATE OR DELETE ON public.staff_moderation_audit
FOR EACH ROW EXECUTE FUNCTION public.staff_audit_immutable();

CREATE OR REPLACE FUNCTION public.staff_record_moderation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_marker text;
BEGIN
  IF old.status IS NOT DISTINCT FROM new.status THEN RETURN new; END IF;
  IF public.staff_can('community.moderate') IS NOT TRUE THEN RETURN new; END IF;
  SELECT s.staff_marker INTO v_marker FROM public.staff_access s
    WHERE s.user_id=auth.uid() AND s.active AND s.revoked_at IS NULL;
  IF v_marker IS NOT NULL THEN
    INSERT INTO public.staff_moderation_audit
    (actor_id,actor_marker,object_kind,object_id,old_status,new_status)
    VALUES(auth.uid(),v_marker,tg_table_name,new.id,old.status,new.status);
  END IF;
  RETURN new;
END;
$$;
CREATE TRIGGER forum_posts_staff_audit AFTER UPDATE OF status ON public.forum_posts
FOR EACH ROW EXECUTE FUNCTION public.staff_record_moderation();
CREATE TRIGGER forum_replies_staff_audit AFTER UPDATE OF status ON public.forum_replies
FOR EACH ROW EXECUTE FUNCTION public.staff_record_moderation();
CREATE TRIGGER forum_reports_staff_audit AFTER UPDATE OF status ON public.forum_reports
FOR EACH ROW EXECUTE FUNCTION public.staff_record_moderation();

        THEN (SELECT auth.jwt()->>'session_id')::uuid
        ELSE NULL::uuid END
      AND (s.not_after IS NULL OR s.not_after > now())
      AND u.email_confirmed_at IS NOT NULL
      AND (u.banned_until IS NULL OR u.banned_until < now())
      AND (SELECT auth.jwt()->>'aal') = 'aal2'
  );
$;
REVOKE ALL ON FUNCTION public.staff_session_live() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_session_live() TO authenticated;

-- The only safe self-discovery path; never return another person's grant.
CREATE OR REPLACE FUNCTION public.my_staff_profile()
RETURNS TABLE (staff_marker text, role text, permissions text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.staff_marker, s.role, s.permissions
  FROM public.staff_access s
  WHERE s.user_id = (SELECT auth.uid()) AND s.active AND s.revoked_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.my_staff_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_profile() TO authenticated;

-- Defense in depth for every privileged server action.
CREATE OR REPLACE FUNCTION public.staff_can(p_capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(
    (SELECT (s.role='owner' OR p_capability=ANY(s.permissions))
    FROM public.staff_access s
    WHERE s.user_id=(SELECT auth.uid())
      AND s.active AND s.revoked_at IS NULL
      AND s.staff_marker ~ '^KYM-(OWN|STAFF)-[0-9A-F]{16}$'
      AND p_capability=ANY(ARRAY['dashboard.read','users.read','catalog.review','recipes.review',
       'community.moderate','tickets.manage','prices.read','scrapers.read','scrapers.manage',
       'billing.read','billing.grant','staff.manage','platform.shutdown','platform.restore']::text[])
      AND (SELECT auth.jwt()->>'aal')='aal2'),
    false
  );
$$;
REVOKE ALL ON FUNCTION public.staff_can(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_can(text) TO authenticated;

-- Granting a role or permission is NEVER allowed to non-owners.
-- The database itself checks signed Supabase AAL2 and reads the owner row from private storage.
CREATE OR REPLACE FUNCTION public.owner_manage_staff(
  p_target uuid, p_role text, p_permissions text[], p_active boolean
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_marker text;
  v_allowed text[];
  v_old_role text;
  v_marker text;
BEGIN
  IF v_actor IS NULL OR COALESCE(auth.jwt()->>'aal','') <> 'aal2' THEN
    RAISE EXCEPTION 'staff authorization denied' USING ERRCODE='42501';
  END IF;
  SELECT s.staff_marker INTO v_actor_marker FROM public.staff_access s
  WHERE s.user_id=v_actor AND s.role='owner' AND s.active
    AND s.revoked_at IS NULL AND s.staff_marker ~ '^KYM-OWN-[0-9A-F]{16}$';
  IF v_actor_marker IS NULL THEN
    RAISE EXCEPTION 'staff authorization denied' USING ERRCODE='42501';
  END IF;
  IF p_target IS NULL OR p_target = v_actor OR p_role='owner' OR p_active IS NULL OR p_permissions IS NULL THEN
    RAISE EXCEPTION 'invalid staff change' USING ERRCODE='22023';
  END IF;
  v_allowed := CASE p_role
    WHEN 'administrator' THEN ARRAY['dashboard.read','users.read','catalog.review','recipes.review',
      'community.moderate','tickets.manage','prices.read','scrapers.read','scrapers.manage','billing.read']::text[]
    WHEN 'moderator' THEN ARRAY['dashboard.read','community.moderate','tickets.manage']::text[]
    WHEN 'support' THEN ARRAY['dashboard.read','users.read','tickets.manage']::text[]
    WHEN 'analyst' THEN ARRAY['dashboard.read','prices.read','scrapers.read','billing.read']::text[]
    ELSE NULL
  END;
  IF v_allowed IS NULL OR NOT p_permissions <@ v_allowed
    OR cardinality(p_permissions) <> (SELECT count(DISTINCT x) FROM unnest(p_permissions) AS t(x)) THEN
    RAISE EXCEPTION 'invalid staff permissions' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u
    WHERE u.id=p_target AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until < now())) THEN
    RAISE EXCEPTION 'target has no approved confirmed account' USING ERRCODE='22023';
  END IF;
  SELECT s.role INTO v_old_role FROM public.staff_access s WHERE s.user_id=p_target;
  INSERT INTO public.staff_access(user_id,role,permissions,active,granted_by,revoked_at)
  VALUES(p_target,p_role,p_permissions,p_active,v_actor,CASE WHEN p_active THEN NULL ELSE now() END)
  ON CONFLICT (user_id) DO UPDATE SET
    role=excluded.role, permissions=excluded.permissions, active=excluded.active,
    revoked_at=excluded.revoked_at, updated_at=now(), granted_by=v_actor
  RETURNING staff_marker INTO v_marker;
  INSERT INTO public.staff_access_audit(actor_id,actor_marker,target_id,event_type,previous_role,new_role,current_permissions)
  VALUES(v_actor,v_actor_marker,p_target,
    CASE WHEN v_old_role IS NULL THEN 'grant' WHEN p_active THEN 'change' ELSE 'revoke' END,
    v_old_role,p_role,p_permissions);
  RETURN v_marker;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_manage_staff(uuid,text,text[],boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_manage_staff(uuid,text,text[],boolean) TO authenticated;


-- Owner-only directory; no user can enumerate other employees or their markers through public RLS.
CREATE OR REPLACE FUNCTION public.owner_list_staff()
RETURNS TABLE(user_id uuid, email text, staff_marker text, role text, permissions text[], active boolean, granted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR COALESCE((SELECT auth.jwt()->>'aal'),'') <> 'aal2'
    OR NOT EXISTS (SELECT 1 FROM public.staff_access s
      WHERE s.user_id=(SELECT auth.uid()) AND s.role='owner' AND s.active
        AND s.revoked_at IS NULL AND s.staff_marker ~ '^KYM-OWN-[0-9A-F]{16}$') THEN
    RAISE EXCEPTION 'owner authorization required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.user_id, u.email::text, s.staff_marker, s.role,
    s.permissions, s.active, s.granted_at
    FROM public.staff_access s JOIN auth.users u ON u.id=s.user_id
    ORDER BY s.granted_at DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_list_staff() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_list_staff() TO authenticated;

-- Lookup is exact-match, only available after owner MFA; never search arbitrary e-mails publicly.
CREATE OR REPLACE FUNCTION public.owner_manage_staff_email(
  p_email text, p_role text, p_permissions text[], p_active boolean
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_target uuid;
BEGIN
  IF (SELECT public.staff_can('staff.manage')) IS NOT TRUE THEN
    RAISE EXCEPTION 'owner authorization required' USING ERRCODE='42501';
  END IF;
  IF p_email IS NULL OR char_length(p_email) > 254 OR char_length(p_email) < 5 THEN
    RAISE EXCEPTION 'invalid account' USING ERRCODE='22023';
  END IF;
  SELECT u.id INTO v_target FROM auth.users u
    WHERE lower(u.email)=lower(trim(p_email)) AND u.email_confirmed_at IS NOT NULL
      AND (u.banned_until IS NULL OR u.banned_until < now())
    LIMIT 1;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'confirmed account not found' USING ERRCODE='22023';
  END IF;
  RETURN public.owner_manage_staff(v_target,p_role,p_permissions,p_active);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_manage_staff_email(text,text,text[],boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_manage_staff_email(text,text,text[],boolean) TO authenticated;


-- Moderation is explicitly granted only to approved, currently active MFA staff.
-- Retain the legacy administrator policies during a staged rollout.
-- PostgreSQL RLS combines the permissive moderator policies with existing public/author policies.
CREATE POLICY forum_posts_staff_moderator_read ON public.forum_posts
FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_posts_staff_moderator_write ON public.forum_posts
FOR UPDATE TO authenticated
USING ((SELECT public.staff_can('community.moderate')))
WITH CHECK ((SELECT public.staff_can('community.moderate')));

CREATE POLICY forum_replies_staff_moderator_read ON public.forum_replies
FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_replies_staff_moderator_write ON public.forum_replies
FOR UPDATE TO authenticated
USING ((SELECT public.staff_can('community.moderate')))
WITH CHECK ((SELECT public.staff_can('community.moderate')));

CREATE POLICY forum_reports_staff_moderator_read ON public.forum_reports
FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_reports_staff_moderator_write ON public.forum_reports
FOR UPDATE TO authenticated
USING ((SELECT public.staff_can('community.moderate')))
WITH CHECK ((SELECT public.staff_can('community.moderate')));

-- Staff moderation events retain the unique non-secret marker for incident attribution.
CREATE TABLE IF NOT EXISTS public.staff_moderation_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  actor_marker text NOT NULL,
  object_kind text NOT NULL CHECK (object_kind IN ('forum_posts','forum_replies','forum_reports')),
  object_id uuid NOT NULL,
  old_status text NOT NULL,
  new_status text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_moderation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_moderation_audit FROM PUBLIC, anon, authenticated;
CREATE TRIGGER staff_moderation_audit_immutable BEFORE UPDATE OR DELETE ON public.staff_moderation_audit
FOR EACH ROW EXECUTE FUNCTION public.staff_audit_immutable();

CREATE OR REPLACE FUNCTION public.staff_record_moderation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_marker text;
BEGIN
  IF old.status IS NOT DISTINCT FROM new.status THEN RETURN new; END IF;
  IF public.staff_can('community.moderate') IS NOT TRUE THEN RETURN new; END IF;
  SELECT s.staff_marker INTO v_marker FROM public.staff_access s
    WHERE s.user_id=auth.uid() AND s.active AND s.revoked_at IS NULL;
  IF v_marker IS NOT NULL THEN
    INSERT INTO public.staff_moderation_audit
    (actor_id,actor_marker,object_kind,object_id,old_status,new_status)
    VALUES(auth.uid(),v_marker,tg_table_name,new.id,old.status,new.status);
  END IF;
  RETURN new;
END;
$$;
CREATE TRIGGER forum_posts_staff_audit AFTER UPDATE OF status ON public.forum_posts
FOR EACH ROW EXECUTE FUNCTION public.staff_record_moderation();
CREATE TRIGGER forum_replies_staff_audit AFTER UPDATE OF status ON public.forum_replies
FOR EACH ROW EXECUTE FUNCTION public.staff_record_moderation();
CREATE TRIGGER forum_reports_staff_audit AFTER UPDATE OF status ON public.forum_reports
FOR EACH ROW EXECUTE FUNCTION public.staff_record_moderation();

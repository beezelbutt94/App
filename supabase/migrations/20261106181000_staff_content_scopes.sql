-- Least-privilege staff access is additive to existing owner policies.
-- No row is exposed unless the caller has an active grant and aal2 MFA via staff_can().
-- Apply only after the staff_roles_v1 migration; feature rollout stays controlled.
CREATE POLICY forum_posts_staff_read ON public.forum_posts
  FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_posts_staff_moderate ON public.forum_posts
  FOR UPDATE TO authenticated
  USING ((SELECT public.staff_can('community.moderate')))
  WITH CHECK ((SELECT public.staff_can('community.moderate')));

CREATE POLICY forum_replies_staff_read ON public.forum_replies
  FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_replies_staff_moderate ON public.forum_replies
  FOR UPDATE TO authenticated
  USING ((SELECT public.staff_can('community.moderate')))
  WITH CHECK ((SELECT public.staff_can('community.moderate')));

CREATE POLICY forum_reports_staff_read ON public.forum_reports
  FOR SELECT TO authenticated USING ((SELECT public.staff_can('community.moderate')));
CREATE POLICY forum_reports_staff_moderate ON public.forum_reports
  FOR UPDATE TO authenticated
  USING ((SELECT public.staff_can('community.moderate')))
  WITH CHECK ((SELECT public.staff_can('community.moderate')));

-- Editors may create/review sourced media, but cannot DELETE assets permanently.
-- Existing app_admin policy preserves the founder's legacy access during migration.
CREATE POLICY media_library_staff_read ON public.media_library
  FOR SELECT TO authenticated USING ((SELECT public.staff_can('catalog.review')));
CREATE POLICY media_library_staff_submit ON public.media_library
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.staff_can('catalog.review')));
CREATE POLICY media_library_staff_edit ON public.media_library
  FOR UPDATE TO authenticated
  USING ((SELECT public.staff_can('catalog.review')))
  WITH CHECK ((SELECT public.staff_can('catalog.review')));

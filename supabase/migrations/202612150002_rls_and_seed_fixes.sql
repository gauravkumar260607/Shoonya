-- Adivaani Shoonya — Incremental RLS, Auth Profile Backfill & Grant Hardening
-- Safe and idempotent to run on top of 202612150001_initial_schema.sql via `supabase db push` or Supabase SQL Editor.

-- ============================================================================
-- 1. Non-Recursive SECURITY DEFINER Helpers & Bootstrap Admin Support
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.users WHERE uid = public.current_uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT active FROM public.users WHERE uid = public.current_uid();
$$;

CREATE OR REPLACE FUNCTION public.is_bootstrap_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT (
    auth.uid() IS NOT NULL
    AND LOWER(COALESCE(auth.jwt()->>'email', '')) = 'gauravkumar260607@gmail.com'
    AND EXISTS (
      SELECT 1
      FROM auth.users au
      WHERE au.id = auth.uid()
        AND LOWER(COALESCE(au.email, '')) = 'gauravkumar260607@gmail.com'
        AND COALESCE(au.email_confirmed_at, au.confirmed_at) IS NOT NULL
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(public.current_user_role() = 'Administrator', FALSE)
    OR public.is_bootstrap_admin();
$$;

CREATE OR REPLACE FUNCTION public.is_reviewer_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_admin()
    OR COALESCE(public.current_user_role() IN ('Reviewer', 'Superchecker'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_superchecker_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_admin()
    OR COALESCE(public.current_user_role() = 'Superchecker', FALSE);
$$;

CREATE OR REPLACE FUNCTION public.adjust_dataset_record_count(p_dataset_id TEXT, p_delta INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  UPDATE public.datasets
  SET record_count = GREATEST(0, record_count + p_delta),
      updated_at = NOW()
  WHERE id = p_dataset_id
    AND (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
END;
$$;

-- ============================================================================
-- 2. Auth User Sync Trigger & Existing Account Profile Backfill
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  assigned_role TEXT;
  assigned_active BOOLEAN;
  user_name TEXT;
  user_email TEXT;
  invite_row RECORD;
BEGIN
  user_email := LOWER(TRIM(COALESCE(NEW.email, NEW.id::text || '@local')));

  SELECT u.uid, u.role, u.active, u.display_name
  INTO invite_row
  FROM public.users u
  WHERE LOWER(u.email) = user_email
    AND u.uid <> NEW.id::text
    AND NOT EXISTS (
      SELECT 1 FROM auth.users au WHERE au.id::text = u.uid
    )
  LIMIT 1;

  IF FOUND THEN
    DELETE FROM public.user_directory WHERE uid = invite_row.uid;
    DELETE FROM public.users WHERE uid = invite_row.uid;
  END IF;

  assigned_role := CASE
    WHEN user_email = 'gauravkumar260607@gmail.com' THEN 'Administrator'
    WHEN invite_row.role IN ('Administrator', 'Annotator', 'Reviewer', 'Superchecker') THEN invite_row.role
    ELSE 'Annotator'
  END;
  assigned_active := COALESCE(invite_row.active, TRUE);
  user_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(TRIM(invite_row.display_name), ''),
    NULLIF(SPLIT_PART(user_email, '@', 1), ''),
    'Linguist'
  );

  INSERT INTO public.users (uid, email, display_name, role, active)
  VALUES (NEW.id::text, user_email, user_name, assigned_role, assigned_active)
  ON CONFLICT (uid) DO UPDATE
    SET email = EXCLUDED.email,
        display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), public.users.display_name),
        role = CASE
          WHEN assigned_role = 'Administrator' THEN 'Administrator'
          ELSE public.users.role
        END,
        updated_at = NOW();

  INSERT INTO public.user_directory (uid, display_name, role, active)
  VALUES (NEW.id::text, user_name, assigned_role, assigned_active)
  ON CONFLICT (uid) DO UPDATE
    SET display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), public.user_directory.display_name),
        role = CASE
          WHEN assigned_role = 'Administrator' THEN 'Administrator'
          ELSE public.user_directory.role
        END,
        updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Backfill profiles for any existing auth.users accounts (including bootstrap admin)
DO $$
DECLARE
  au RECORD;
  invite_row RECORD;
  v_email TEXT;
  v_role TEXT;
  v_active BOOLEAN;
  v_name TEXT;
BEGIN
  FOR au IN SELECT id, email, raw_user_meta_data FROM auth.users LOOP
    v_email := LOWER(TRIM(COALESCE(au.email, au.id::text || '@local')));

    SELECT u.uid, u.role, u.active, u.display_name
    INTO invite_row
    FROM public.users u
    WHERE LOWER(u.email) = v_email
      AND u.uid <> au.id::text
      AND NOT EXISTS (SELECT 1 FROM auth.users other_au WHERE other_au.id::text = u.uid)
    LIMIT 1;

    IF FOUND THEN
      DELETE FROM public.user_directory WHERE uid = invite_row.uid;
      DELETE FROM public.users WHERE uid = invite_row.uid;
    END IF;

    v_role := CASE
      WHEN v_email = 'gauravkumar260607@gmail.com' THEN 'Administrator'
      WHEN invite_row.role IN ('Administrator', 'Annotator', 'Reviewer', 'Superchecker') THEN invite_row.role
      ELSE 'Annotator'
    END;
    v_active := COALESCE(invite_row.active, TRUE);
    v_name := COALESCE(
      NULLIF(TRIM(au.raw_user_meta_data->>'full_name'), ''),
      NULLIF(TRIM(au.raw_user_meta_data->>'name'), ''),
      NULLIF(TRIM(invite_row.display_name), ''),
      NULLIF(SPLIT_PART(v_email, '@', 1), ''),
      'Linguist'
    );

    INSERT INTO public.users (uid, email, display_name, role, active)
    VALUES (au.id::text, v_email, v_name, v_role, v_active)
    ON CONFLICT (uid) DO UPDATE
      SET email = EXCLUDED.email,
          display_name = COALESCE(NULLIF(public.users.display_name, ''), EXCLUDED.display_name),
          role = CASE
            WHEN v_role = 'Administrator' THEN 'Administrator'
            ELSE public.users.role
          END,
          updated_at = NOW();

    INSERT INTO public.user_directory (uid, display_name, role, active)
    VALUES (au.id::text, v_name, v_role, v_active)
    ON CONFLICT (uid) DO UPDATE
      SET display_name = COALESCE(NULLIF(public.user_directory.display_name, ''), EXCLUDED.display_name),
          role = CASE
            WHEN v_role = 'Administrator' THEN 'Administrator'
            ELSE public.user_directory.role
          END,
          updated_at = NOW();
  END LOOP;
END $$;

-- ============================================================================
-- 3. Hardened Non-Recursive RLS Policies
-- ============================================================================

-- Users (zero self-select recursion, verified bootstrap admin)
DROP POLICY IF EXISTS users_select ON public.users;
CREATE POLICY users_select ON public.users FOR SELECT TO authenticated
  USING (uid = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS users_insert ON public.users;
CREATE POLICY users_insert ON public.users FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (uid = public.current_uid() AND role = 'Annotator')
  );

DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users FOR UPDATE TO authenticated
  USING (uid = public.current_uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      uid = public.current_uid()
      AND role = COALESCE(public.current_user_role(), 'Annotator')
      AND active = COALESCE(public.current_user_active(), TRUE)
    )
  );

DROP POLICY IF EXISTS users_delete ON public.users;
CREATE POLICY users_delete ON public.users FOR DELETE TO authenticated
  USING (public.is_admin());

-- User Directory (non-PII team lookup; prevents self role/status escalation)
DROP POLICY IF EXISTS user_directory_upsert ON public.user_directory;
DROP POLICY IF EXISTS user_directory_insert ON public.user_directory;
CREATE POLICY user_directory_insert ON public.user_directory FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      uid = public.current_uid()
      AND role = COALESCE(public.current_user_role(), 'Annotator')
      AND active = COALESCE(public.current_user_active(), TRUE)
    )
  );

DROP POLICY IF EXISTS user_directory_update ON public.user_directory;
CREATE POLICY user_directory_update ON public.user_directory FOR UPDATE TO authenticated
  USING (uid = public.current_uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      uid = public.current_uid()
      AND role = COALESCE(public.current_user_role(), 'Annotator')
      AND active = COALESCE(public.current_user_active(), TRUE)
    )
  );

DROP POLICY IF EXISTS user_directory_delete ON public.user_directory;
CREATE POLICY user_directory_delete ON public.user_directory FOR DELETE TO authenticated
  USING (public.is_admin());

-- Datasets, Records, Versions (allow admin + owners)
DROP POLICY IF EXISTS datasets_insert ON public.datasets;
CREATE POLICY datasets_insert ON public.datasets FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS records_insert ON public.dataset_records;
CREATE POLICY records_insert ON public.dataset_records FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS versions_insert ON public.dataset_versions;
CREATE POLICY versions_insert ON public.dataset_versions FOR INSERT TO authenticated
  WITH CHECK (actor_id = public.current_uid() OR public.is_admin());

-- Tasks (tightened USING + smooth Pending pull / Reviewer / Superchecker transitions)
DROP POLICY IF EXISTS tasks_update ON public.tasks;
CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated
  USING (
    public.is_admin()
    OR (status = 'Pending' AND (assigned_to IS NULL OR assigned_to = ''))
    OR (assigned_to = public.current_uid() AND status NOT IN ('Approved', 'Rejected'))
    OR (public.is_reviewer_or_admin() AND status IN ('Submitted', 'Under Review', 'Revision Required'))
    OR (public.is_superchecker_or_admin() AND status = 'Under Review')
  )
  WITH CHECK (
    public.is_admin()
    OR (status IN ('Assigned', 'In Progress', 'Submitted') AND assigned_to = public.current_uid())
    OR (public.is_reviewer_or_admin() AND status IN ('Under Review', 'Revision Required', 'Rejected'))
    OR (public.is_superchecker_or_admin() AND status IN ('Approved', 'Rejected'))
  );

-- Annotations, Reviews, Superchecks, Files, Audit, Dictionary, Resources
DROP POLICY IF EXISTS annotations_insert ON public.annotations;
CREATE POLICY annotations_insert ON public.annotations FOR INSERT TO authenticated
  WITH CHECK (author_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS reviews_insert ON public.reviews;
CREATE POLICY reviews_insert ON public.reviews FOR INSERT TO authenticated
  WITH CHECK ((public.is_reviewer_or_admin() AND reviewer_id = public.current_uid()) OR public.is_admin());

DROP POLICY IF EXISTS superchecks_insert ON public.superchecks;
CREATE POLICY superchecks_insert ON public.superchecks FOR INSERT TO authenticated
  WITH CHECK ((public.is_superchecker_or_admin() AND superchecker_id = public.current_uid()) OR public.is_admin());

DROP POLICY IF EXISTS files_insert ON public.files;
CREATE POLICY files_insert ON public.files FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS audit_insert ON public.audit_logs;
CREATE POLICY audit_insert ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (actor_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS dict_insert ON public.dictionary_entries;
CREATE POLICY dict_insert ON public.dictionary_entries FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS resources_insert ON public.language_resources;
CREATE POLICY resources_insert ON public.language_resources FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());

-- ============================================================================
-- 4. Explicit Grants for Authenticated Role
-- ============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.current_uid(),
  public.current_user_role(),
  public.current_user_active(),
  public.is_bootstrap_admin(),
  public.is_admin(),
  public.is_reviewer_or_admin(),
  public.is_superchecker_or_admin(),
  public.adjust_dataset_record_count(TEXT, INTEGER)
TO authenticated;

NOTIFY pgrst, 'reload schema';

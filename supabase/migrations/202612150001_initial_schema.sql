-- Adivaani Shoonya — Complete Supabase PostgreSQL Schema, Triggers, RLS & Storage Policies
-- Run via `supabase db push` or in the Supabase SQL Editor after linking project `mwgxbkzxxoppriwiernu`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. Core Timestamp & Identity Helper Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.current_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(auth.uid()::text, '');
$$;

-- ============================================================================
-- 2. Tables (22 Domain Tables Matching src/types/platform.ts)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Annotator'
    CHECK (role IN ('Administrator', 'Annotator', 'Reviewer', 'Superchecker')),
  organization_id TEXT,
  preferred_language TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_directory (
  uid TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Annotator'
    CHECK (role IN ('Administrator', 'Annotator', 'Reviewer', 'Superchecker')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  organization_id TEXT NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  description TEXT,
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.languages (
  id TEXT PRIMARY KEY,
  english_name TEXT NOT NULL,
  native_name TEXT NOT NULL,
  iso_code TEXT NOT NULL,
  script TEXT NOT NULL,
  supports_translation BOOLEAN NOT NULL DEFAULT TRUE,
  supports_asr BOOLEAN NOT NULL DEFAULT TRUE,
  supports_tts BOOLEAN NOT NULL DEFAULT TRUE,
  supports_ocr BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  dataset_type TEXT NOT NULL
    CHECK (dataset_type IN ('SentenceText', 'TranslationPair', 'OCRDocument', 'BlockText', 'Conversation', 'SpeechConversation')),
  language TEXT NOT NULL,
  target_language TEXT,
  description TEXT,
  record_count INTEGER NOT NULL DEFAULT 0 CHECK (record_count >= 0),
  workspace_id TEXT,
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dataset_records (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES public.datasets(id) ON DELETE CASCADE,
  dataset_type TEXT NOT NULL
    CHECK (dataset_type IN ('SentenceText', 'TranslationPair', 'OCRDocument', 'BlockText', 'Conversation', 'SpeechConversation')),
  language TEXT NOT NULL,
  target_language TEXT,
  domain TEXT,
  quality_status TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dataset_versions (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES public.datasets(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  summary TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0 CHECK (record_count >= 0),
  actor_id TEXT NOT NULL,
  actor_name TEXT,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE RESTRICT,
  dataset_id TEXT NOT NULL REFERENCES public.datasets(id) ON DELETE RESTRICT,
  annotation_type TEXT NOT NULL,
  source_language TEXT NOT NULL,
  target_language TEXT,
  task_count INTEGER NOT NULL DEFAULT 0 CHECK (task_count >= 0),
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Published', 'Archived')),
  annotator_ids TEXT[] NOT NULL DEFAULT '{}',
  reviewer_ids TEXT[] NOT NULL DEFAULT '{}',
  superchecker_ids TEXT[] NOT NULL DEFAULT '{}',
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  dataset_id TEXT NOT NULL REFERENCES public.datasets(id) ON DELETE CASCADE,
  record_id TEXT NOT NULL REFERENCES public.dataset_records(id) ON DELETE CASCADE,
  annotation_type TEXT NOT NULL,
  source_language TEXT NOT NULL,
  target_language TEXT,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Assigned', 'In Progress', 'Submitted', 'Under Review', 'Revision Required', 'Approved', 'Rejected')),
  assigned_to TEXT,
  reviewer_id TEXT,
  superchecker_id TEXT,
  draft_data JSONB,
  submitted_data JSONB,
  review_data JSONB,
  supercheck_data JSONB,
  revision_count INTEGER NOT NULL DEFAULT 0 CHECK (revision_count >= 0),
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.annotations (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  record_id TEXT NOT NULL REFERENCES public.dataset_records(id) ON DELETE CASCADE,
  annotation_type TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('Draft', 'Submitted', 'Approved', 'Rejected', 'Revision Required')),
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reviews (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  annotation_id TEXT,
  reviewer_id TEXT NOT NULL,
  reviewer_name TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('Approved', 'Rejected', 'Revision Required')),
  comment TEXT,
  final_rating INTEGER CHECK (final_rating IS NULL OR (final_rating >= 0 AND final_rating <= 4)),
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.superchecks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  superchecker_id TEXT NOT NULL,
  superchecker_name TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('Approved', 'Rejected')),
  comment TEXT,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.processing_jobs (
  id TEXT PRIMARY KEY,
  tool_type TEXT NOT NULL
    CHECK (tool_type IN ('text-to-text', 'ocr', 'speech-to-text', 'speech-to-speech', 'text-to-speech', 'video-subtitle', 'transliteration')),
  user_id TEXT NOT NULL,
  source_language TEXT NOT NULL,
  target_language TEXT,
  status TEXT NOT NULL CHECK (status IN ('Completed', 'Failed')),
  input_summary TEXT,
  output_summary TEXT,
  result_payload JSONB,
  file_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.files (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  category TEXT NOT NULL CHECK (category IN ('image', 'pdf', 'zip', 'audio', 'video', 'other')),
  storage_key TEXT NOT NULL,
  download_url TEXT NOT NULL,
  dataset_id TEXT,
  uploaded_by TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  link_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_name TEXT,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.settings (
  id TEXT PRIMARY KEY,
  ocr_max_size_mb INTEGER NOT NULL DEFAULT 15 CHECK (ocr_max_size_mb BETWEEN 1 AND 500),
  video_max_size_mb INTEGER NOT NULL DEFAULT 100 CHECK (video_max_size_mb BETWEEN 1 AND 2000),
  max_translation_chars INTEGER NOT NULL DEFAULT 5000 CHECK (max_translation_chars BETWEEN 100 AND 50000),
  domain_options TEXT[] NOT NULL DEFAULT ARRAY[
    'Business','Culture','General','News','Education','Legal','Government Press Release',
    'Healthcare','Agriculture','Automobile','Tourism','Financial','Movies','Subtitles',
    'Sports','Technology','Lifestyle','Entertainment','Parliamentary','Art and Culture',
    'Economy','History','Philosophy','Religion','National Security and Defence',
    'Literature','Geography'
  ],
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dictionary_entries (
  id TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  language TEXT NOT NULL,
  target_language TEXT,
  part_of_speech TEXT NOT NULL,
  meaning TEXT NOT NULL,
  translation TEXT,
  example_sentence TEXT,
  domain TEXT,
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.saved_phrases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source_language TEXT NOT NULL,
  target_language TEXT NOT NULL,
  source_text TEXT NOT NULL,
  translated_text TEXT NOT NULL,
  category TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.language_resources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('primer', 'folklore', 'song', 'proverb', 'grammar', 'other')),
  language TEXT NOT NULL,
  script TEXT,
  content TEXT NOT NULL,
  translation TEXT,
  media_url TEXT,
  author_name TEXT,
  owner_id TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.jago_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  language TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_dataset_records_dataset_id ON public.dataset_records(dataset_id);
CREATE INDEX IF NOT EXISTS idx_dataset_versions_dataset_id ON public.dataset_versions(dataset_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_annotations_task_id ON public.annotations(task_id);
CREATE INDEX IF NOT EXISTS idx_reviews_task_id ON public.reviews(task_id);
CREATE INDEX IF NOT EXISTS idx_superchecks_task_id ON public.superchecks(task_id);
CREATE INDEX IF NOT EXISTS idx_processing_jobs_user_id ON public.processing_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_phrases_user_id ON public.saved_phrases(user_id);
CREATE INDEX IF NOT EXISTS idx_jago_messages_user_session ON public.jago_messages(user_id, session_id);
CREATE INDEX IF NOT EXISTS idx_dictionary_entries_language ON public.dictionary_entries(language);
CREATE INDEX IF NOT EXISTS idx_language_resources_category ON public.language_resources(category);

-- ============================================================================
-- 4. Updated-At Triggers, Auth Sync & Atomic Record Counter RPC
-- ============================================================================

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'user_directory', 'organizations', 'workspaces', 'languages',
    'datasets', 'dataset_records', 'projects', 'tasks', 'annotations',
    'settings', 'dictionary_entries', 'saved_phrases', 'language_resources'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at()',
      t, t
    );
  END LOOP;
END $$;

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

-- Backfill profiles for any auth.users that existed prior to trigger/migration execution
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
-- 5. Role-Checking Security Functions (SECURITY DEFINER, Non-Recursive)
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
-- 6. Row Level Security (RLS) Policies on All 22 Tables
-- ============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_directory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataset_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataset_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.superchecks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictionary_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_phrases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.language_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jago_messages ENABLE ROW LEVEL SECURITY;

-- Users (PII isolated, zero self-select recursion)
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
DROP POLICY IF EXISTS user_directory_select ON public.user_directory;
CREATE POLICY user_directory_select ON public.user_directory FOR SELECT TO authenticated
  USING (TRUE);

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

-- Organizations, Workspaces, Languages, Settings
DROP POLICY IF EXISTS orgs_select ON public.organizations;
CREATE POLICY orgs_select ON public.organizations FOR SELECT TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS orgs_admin_write ON public.organizations;
CREATE POLICY orgs_admin_write ON public.organizations FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS workspaces_select ON public.workspaces;
CREATE POLICY workspaces_select ON public.workspaces FOR SELECT TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS workspaces_admin_write ON public.workspaces;
CREATE POLICY workspaces_admin_write ON public.workspaces FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS languages_select ON public.languages;
CREATE POLICY languages_select ON public.languages FOR SELECT TO authenticated
  USING (TRUE);
DROP POLICY IF EXISTS languages_admin_write ON public.languages;
CREATE POLICY languages_admin_write ON public.languages FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS settings_select ON public.settings;
CREATE POLICY settings_select ON public.settings FOR SELECT TO authenticated
  USING (TRUE);
DROP POLICY IF EXISTS settings_admin_write ON public.settings;
CREATE POLICY settings_admin_write ON public.settings FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Datasets, Dataset Records & Dataset Versions
DROP POLICY IF EXISTS datasets_select ON public.datasets;
CREATE POLICY datasets_select ON public.datasets FOR SELECT TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS datasets_insert ON public.datasets;
CREATE POLICY datasets_insert ON public.datasets FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS datasets_update ON public.datasets;
CREATE POLICY datasets_update ON public.datasets FOR UPDATE TO authenticated
  USING (owner_id = public.current_uid() OR public.is_admin())
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS datasets_delete ON public.datasets;
CREATE POLICY datasets_delete ON public.datasets FOR DELETE TO authenticated
  USING (owner_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS records_select ON public.dataset_records;
CREATE POLICY records_select ON public.dataset_records FOR SELECT TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS records_insert ON public.dataset_records;
CREATE POLICY records_insert ON public.dataset_records FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS records_update ON public.dataset_records;
CREATE POLICY records_update ON public.dataset_records FOR UPDATE TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin())
  WITH CHECK (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS records_delete ON public.dataset_records;
CREATE POLICY records_delete ON public.dataset_records FOR DELETE TO authenticated
  USING (owner_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS versions_select ON public.dataset_versions;
CREATE POLICY versions_select ON public.dataset_versions FOR SELECT TO authenticated
  USING (is_shared = TRUE OR actor_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS versions_insert ON public.dataset_versions;
CREATE POLICY versions_insert ON public.dataset_versions FOR INSERT TO authenticated
  WITH CHECK (actor_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS versions_delete ON public.dataset_versions;
CREATE POLICY versions_delete ON public.dataset_versions FOR DELETE TO authenticated
  USING (public.is_admin());

-- Projects
DROP POLICY IF EXISTS projects_select ON public.projects;
CREATE POLICY projects_select ON public.projects FOR SELECT TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS projects_admin_write ON public.projects;
CREATE POLICY projects_admin_write ON public.projects FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Tasks
DROP POLICY IF EXISTS tasks_select ON public.tasks;
CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated
  USING (
    is_shared = TRUE
    OR assigned_to = public.current_uid()
    OR reviewer_id = public.current_uid()
    OR superchecker_id = public.current_uid()
    OR owner_id = public.current_uid()
    OR public.is_admin()
  );
DROP POLICY IF EXISTS tasks_admin_insert ON public.tasks;
CREATE POLICY tasks_admin_insert ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());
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
DROP POLICY IF EXISTS tasks_admin_delete ON public.tasks;
CREATE POLICY tasks_admin_delete ON public.tasks FOR DELETE TO authenticated
  USING (public.is_admin());

-- Annotations, Reviews, Superchecks
DROP POLICY IF EXISTS annotations_select ON public.annotations;
CREATE POLICY annotations_select ON public.annotations FOR SELECT TO authenticated
  USING (is_shared = TRUE OR author_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS annotations_insert ON public.annotations;
CREATE POLICY annotations_insert ON public.annotations FOR INSERT TO authenticated
  WITH CHECK (author_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS annotations_update ON public.annotations;
CREATE POLICY annotations_update ON public.annotations FOR UPDATE TO authenticated
  USING (author_id = public.current_uid() OR public.is_admin())
  WITH CHECK (author_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS annotations_delete ON public.annotations;
CREATE POLICY annotations_delete ON public.annotations FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS reviews_select ON public.reviews;
CREATE POLICY reviews_select ON public.reviews FOR SELECT TO authenticated
  USING (is_shared = TRUE OR reviewer_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS reviews_insert ON public.reviews;
CREATE POLICY reviews_insert ON public.reviews FOR INSERT TO authenticated
  WITH CHECK ((public.is_reviewer_or_admin() AND reviewer_id = public.current_uid()) OR public.is_admin());
DROP POLICY IF EXISTS reviews_delete ON public.reviews;
CREATE POLICY reviews_delete ON public.reviews FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS superchecks_select ON public.superchecks;
CREATE POLICY superchecks_select ON public.superchecks FOR SELECT TO authenticated
  USING (is_shared = TRUE OR superchecker_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS superchecks_insert ON public.superchecks;
CREATE POLICY superchecks_insert ON public.superchecks FOR INSERT TO authenticated
  WITH CHECK ((public.is_superchecker_or_admin() AND superchecker_id = public.current_uid()) OR public.is_admin());
DROP POLICY IF EXISTS superchecks_delete ON public.superchecks;
CREATE POLICY superchecks_delete ON public.superchecks FOR DELETE TO authenticated
  USING (public.is_admin());

-- User-Scoped Collections: Processing Jobs, Notifications, Saved Phrases, Jago Chat
DROP POLICY IF EXISTS jobs_all ON public.processing_jobs;
CREATE POLICY jobs_all ON public.processing_jobs FOR ALL TO authenticated
  USING (user_id = public.current_uid() OR public.is_admin())
  WITH CHECK (user_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (user_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS notifications_insert ON public.notifications;
CREATE POLICY notifications_insert ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (user_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = public.current_uid() OR public.is_admin())
  WITH CHECK (user_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS notifications_delete ON public.notifications;
CREATE POLICY notifications_delete ON public.notifications FOR DELETE TO authenticated
  USING (user_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS phrases_all ON public.saved_phrases;
CREATE POLICY phrases_all ON public.saved_phrases FOR ALL TO authenticated
  USING (user_id = public.current_uid() OR public.is_admin())
  WITH CHECK (user_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS jago_select_insert_delete ON public.jago_messages;
CREATE POLICY jago_select_insert_delete ON public.jago_messages FOR ALL TO authenticated
  USING (user_id = public.current_uid() OR public.is_admin())
  WITH CHECK (user_id = public.current_uid() OR public.is_admin());

-- Files, Audit Logs, Dictionary, Language Resources
DROP POLICY IF EXISTS files_select ON public.files;
CREATE POLICY files_select ON public.files FOR SELECT TO authenticated
  USING (is_shared = TRUE OR uploaded_by = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS files_insert ON public.files;
CREATE POLICY files_insert ON public.files FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS files_delete ON public.files;
CREATE POLICY files_delete ON public.files FOR DELETE TO authenticated
  USING (uploaded_by = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS audit_select ON public.audit_logs;
CREATE POLICY audit_select ON public.audit_logs FOR SELECT TO authenticated
  USING (actor_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS audit_insert ON public.audit_logs;
CREATE POLICY audit_insert ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (actor_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS dict_select ON public.dictionary_entries;
CREATE POLICY dict_select ON public.dictionary_entries FOR SELECT TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS dict_insert ON public.dictionary_entries;
CREATE POLICY dict_insert ON public.dictionary_entries FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS dict_update ON public.dictionary_entries;
CREATE POLICY dict_update ON public.dictionary_entries FOR UPDATE TO authenticated
  USING (owner_id = public.current_uid() OR public.is_admin())
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS dict_delete ON public.dictionary_entries;
CREATE POLICY dict_delete ON public.dictionary_entries FOR DELETE TO authenticated
  USING (owner_id = public.current_uid() OR public.is_admin());

DROP POLICY IF EXISTS resources_select ON public.language_resources;
CREATE POLICY resources_select ON public.language_resources FOR SELECT TO authenticated
  USING (is_shared = TRUE OR owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS resources_insert ON public.language_resources;
CREATE POLICY resources_insert ON public.language_resources FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS resources_update ON public.language_resources;
CREATE POLICY resources_update ON public.language_resources FOR UPDATE TO authenticated
  USING (owner_id = public.current_uid() OR public.is_admin())
  WITH CHECK (owner_id = public.current_uid() OR public.is_admin());
DROP POLICY IF EXISTS resources_delete ON public.language_resources;
CREATE POLICY resources_delete ON public.language_resources FOR DELETE TO authenticated
  USING (owner_id = public.current_uid() OR public.is_admin());

-- ============================================================================
-- 7. Authenticated Schema / Table / Function Grants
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

-- ============================================================================
-- 8. Supabase Storage Bucket & Policies (adivaani-media)
-- ============================================================================

DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public)
  VALUES ('adivaani-media', 'adivaani-media', FALSE)
  ON CONFLICT (id) DO NOTHING;

  DROP POLICY IF EXISTS adivaani_media_read ON storage.objects;
  CREATE POLICY adivaani_media_read ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'adivaani-media');

  DROP POLICY IF EXISTS adivaani_media_insert ON storage.objects;
  CREATE POLICY adivaani_media_insert ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'adivaani-media');

  DROP POLICY IF EXISTS adivaani_media_delete ON storage.objects;
  CREATE POLICY adivaani_media_delete ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'adivaani-media' AND (owner = auth.uid() OR public.is_admin()));
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;

NOTIFY pgrst, 'reload schema';

import { supabase } from '../lib/supabase.ts';
import type {
  PlatformUser,
  UserDirectoryEntry,
  Organization,
  Workspace,
  LanguageEntry,
  Dataset,
  DatasetRecord,
  Project,
  Task,
  AnnotationEntry,
  ReviewEntry,
  SupercheckEntry,
  ProcessingJob,
  FileMetadata,
  NotificationItem,
  AuditLog,
  PlatformSettings,
  DictionaryEntry,
  SavedPhrase,
  LanguageResource,
  ResourceCategory,
  JagoMessage,
  DatasetVersion,
} from '../types/platform.ts';

function client() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  return supabase;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}-${ts}-${rand}`;
}

function unwrap<T>(data: T | null, error: { message: string } | null, context: string): T {
  if (error) {
    console.error(`Supabase error (${context}):`, error);
    throw new Error(error.message || `Database operation failed: ${context}`);
  }
  return data as T;
}

// Row Mappers (snake_case <-> camelCase)
function mapUser(r: Record<string, unknown>): PlatformUser {
  return {
    uid: String(r.uid),
    email: String(r.email || ''),
    displayName: String(r.display_name || ''),
    role: r.role as PlatformUser['role'],
    organizationId: (r.organization_id as string) || undefined,
    preferredLanguage: (r.preferred_language as string) || undefined,
    active: Boolean(r.active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapUserDir(r: Record<string, unknown>): UserDirectoryEntry {
  return {
    uid: String(r.uid),
    displayName: String(r.display_name || ''),
    role: r.role as UserDirectoryEntry['role'],
    active: Boolean(r.active),
    updatedAt: r.updated_at,
  };
}

function mapOrg(r: Record<string, unknown>): Organization {
  return {
    id: String(r.id),
    name: String(r.name),
    description: (r.description as string) || undefined,
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapWorkspace(r: Record<string, unknown>): Workspace {
  return {
    id: String(r.id),
    name: String(r.name),
    organizationId: String(r.organization_id),
    description: (r.description as string) || undefined,
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapLanguage(r: Record<string, unknown>): LanguageEntry {
  return {
    id: String(r.id),
    englishName: String(r.english_name),
    nativeName: String(r.native_name),
    isoCode: String(r.iso_code),
    script: String(r.script),
    supportsTranslation: Boolean(r.supports_translation),
    supportsAsr: Boolean(r.supports_asr),
    supportsTts: Boolean(r.supports_tts),
    supportsOcr: Boolean(r.supports_ocr),
    active: Boolean(r.active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapDataset(r: Record<string, unknown>): Dataset {
  return {
    id: String(r.id),
    name: String(r.name),
    datasetType: r.dataset_type as Dataset['datasetType'],
    language: String(r.language),
    targetLanguage: (r.target_language as string) || undefined,
    description: (r.description as string) || undefined,
    recordCount: Number(r.record_count || 0),
    workspaceId: (r.workspace_id as string) || undefined,
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapDatasetRecord(r: Record<string, unknown>): DatasetRecord {
  return {
    id: String(r.id),
    datasetId: String(r.dataset_id),
    datasetType: r.dataset_type as DatasetRecord['datasetType'],
    language: String(r.language),
    targetLanguage: (r.target_language as string) || undefined,
    domain: (r.domain as string) || undefined,
    qualityStatus: (r.quality_status as string) || undefined,
    payload: (r.payload as Record<string, unknown>) || {},
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapDatasetVersion(r: Record<string, unknown>): DatasetVersion {
  return {
    id: String(r.id),
    datasetId: String(r.dataset_id),
    versionNumber: Number(r.version_number || 1),
    summary: String(r.summary || ''),
    recordCount: Number(r.record_count || 0),
    actorId: String(r.actor_id),
    actorName: (r.actor_name as string) || undefined,
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
  };
}

function mapProject(r: Record<string, unknown>): Project {
  return {
    id: String(r.id),
    title: String(r.title),
    description: (r.description as string) || undefined,
    workspaceId: String(r.workspace_id),
    datasetId: String(r.dataset_id),
    annotationType: r.annotation_type as Project['annotationType'],
    sourceLanguage: String(r.source_language),
    targetLanguage: (r.target_language as string) || undefined,
    taskCount: Number(r.task_count || 0),
    status: r.status as Project['status'],
    annotatorIds: (r.annotator_ids as string[]) || [],
    reviewerIds: (r.reviewer_ids as string[]) || [],
    supercheckerIds: (r.superchecker_ids as string[]) || [],
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapTask(r: Record<string, unknown>): Task {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    datasetId: String(r.dataset_id),
    recordId: String(r.record_id),
    annotationType: r.annotation_type as Task['annotationType'],
    sourceLanguage: String(r.source_language),
    targetLanguage: (r.target_language as string) || undefined,
    status: r.status as Task['status'],
    assignedTo: (r.assigned_to as string) || undefined,
    reviewerId: (r.reviewer_id as string) || undefined,
    supercheckerId: (r.superchecker_id as string) || undefined,
    draftData: (r.draft_data as Record<string, unknown>) || undefined,
    submittedData: (r.submitted_data as Record<string, unknown>) || undefined,
    reviewData: (r.review_data as Record<string, unknown>) || undefined,
    supercheckData: (r.supercheck_data as Record<string, unknown>) || undefined,
    revisionCount: Number(r.revision_count || 0),
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapAnnotation(r: Record<string, unknown>): AnnotationEntry {
  return {
    id: String(r.id),
    taskId: String(r.task_id),
    projectId: String(r.project_id),
    recordId: String(r.record_id),
    annotationType: r.annotation_type as AnnotationEntry['annotationType'],
    authorId: String(r.author_id),
    authorName: (r.author_name as string) || undefined,
    version: Number(r.version || 1),
    payload: (r.payload as Record<string, unknown>) || {},
    status: r.status as AnnotationEntry['status'],
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapReview(r: Record<string, unknown>): ReviewEntry {
  return {
    id: String(r.id),
    taskId: String(r.task_id),
    projectId: String(r.project_id),
    annotationId: (r.annotation_id as string) || undefined,
    reviewerId: String(r.reviewer_id),
    reviewerName: (r.reviewer_name as string) || undefined,
    decision: r.decision as ReviewEntry['decision'],
    comment: (r.comment as string) || undefined,
    finalRating: r.final_rating !== null && r.final_rating !== undefined ? Number(r.final_rating) : undefined,
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
  };
}

function mapSupercheck(r: Record<string, unknown>): SupercheckEntry {
  return {
    id: String(r.id),
    taskId: String(r.task_id),
    projectId: String(r.project_id),
    supercheckerId: String(r.superchecker_id),
    supercheckerName: (r.superchecker_name as string) || undefined,
    decision: r.decision as SupercheckEntry['decision'],
    comment: (r.comment as string) || undefined,
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
  };
}

function mapJob(r: Record<string, unknown>): ProcessingJob {
  return {
    id: String(r.id),
    toolType: r.tool_type as ProcessingJob['toolType'],
    userId: String(r.user_id),
    sourceLanguage: String(r.source_language),
    targetLanguage: (r.target_language as string) || undefined,
    status: r.status as ProcessingJob['status'],
    inputSummary: (r.input_summary as string) || undefined,
    outputSummary: (r.output_summary as string) || undefined,
    resultPayload: (r.result_payload as Record<string, unknown>) || undefined,
    fileId: (r.file_id as string) || undefined,
    errorMessage: (r.error_message as string) || undefined,
    createdAt: r.created_at,
  };
}

function mapFile(r: Record<string, unknown>): FileMetadata {
  return {
    id: String(r.id),
    fileName: String(r.file_name),
    originalName: String(r.original_name),
    mimeType: String(r.mime_type),
    sizeBytes: Number(r.size_bytes || 0),
    category: r.category as FileMetadata['category'],
    storageKey: String(r.storage_key),
    downloadUrl: String(r.download_url),
    datasetId: (r.dataset_id as string) || undefined,
    uploadedBy: String(r.uploaded_by),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
  };
}

function mapNotification(r: Record<string, unknown>): NotificationItem {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    title: String(r.title),
    message: String(r.message),
    category: (r.category as string) || undefined,
    read: Boolean(r.read),
    linkPath: (r.link_path as string) || undefined,
    createdAt: r.created_at,
  };
}

function mapAudit(r: Record<string, unknown>): AuditLog {
  return {
    id: String(r.id),
    actorId: String(r.actor_id),
    actorName: (r.actor_name as string) || undefined,
    actorRole: String(r.actor_role),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    details: (r.details as string) || undefined,
    createdAt: r.created_at,
  };
}

function mapSettings(r: Record<string, unknown>): PlatformSettings {
  return {
    id: String(r.id),
    ocrMaxSizeMb: Number(r.ocr_max_size_mb || 15),
    videoMaxSizeMb: Number(r.video_max_size_mb || 100),
    maxTranslationChars: Number(r.max_translation_chars || 5000),
    domainOptions: (r.domain_options as string[]) || [],
    updatedBy: (r.updated_by as string) || undefined,
    updatedAt: r.updated_at,
  };
}

function mapDict(r: Record<string, unknown>): DictionaryEntry {
  return {
    id: String(r.id),
    word: String(r.word),
    language: String(r.language),
    targetLanguage: (r.target_language as string) || undefined,
    partOfSpeech: String(r.part_of_speech),
    meaning: String(r.meaning),
    translation: (r.translation as string) || undefined,
    exampleSentence: (r.example_sentence as string) || undefined,
    domain: (r.domain as string) || undefined,
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapPhrase(r: Record<string, unknown>): SavedPhrase {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    sourceLanguage: String(r.source_language),
    targetLanguage: String(r.target_language),
    sourceText: String(r.source_text),
    translatedText: String(r.translated_text),
    category: (r.category as string) || undefined,
    notes: (r.notes as string) || undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapResource(r: Record<string, unknown>): LanguageResource {
  return {
    id: String(r.id),
    title: String(r.title),
    category: r.category as ResourceCategory,
    language: String(r.language),
    script: (r.script as string) || undefined,
    content: String(r.content),
    translation: (r.translation as string) || undefined,
    mediaUrl: (r.media_url as string) || undefined,
    authorName: (r.author_name as string) || undefined,
    ownerId: String(r.owner_id),
    isShared: Boolean(r.is_shared),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapJago(r: Record<string, unknown>): JagoMessage {
  return {
    id: String(r.id),
    sessionId: String(r.session_id),
    userId: String(r.user_id),
    language: String(r.language),
    role: r.role as JagoMessage['role'],
    text: String(r.text),
    createdAt: r.created_at,
  };
}

export const supabaseDbService = {
  async getUser(uid: string): Promise<PlatformUser | null> {
    const { data, error } = await client().from('users').select('*').eq('uid', uid).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapUser(data) : null;
  },

  async upsertOwnProfile(params: {
    uid: string;
    email: string;
    displayName: string;
    isBootstrapAdmin: boolean;
  }): Promise<PlatformUser> {
    const sb = client();
    const safeEmail = (params.email || `${params.uid}@local`).trim().toLowerCase().slice(0, 256);
    const fallbackName = safeEmail.includes('@') ? safeEmail.split('@')[0] : 'Linguist';
    const safeDisplayName =
      (params.displayName || fallbackName || 'Linguist').trim().slice(0, 120) || 'Linguist';

    const existing = await this.getUser(params.uid);
    if (existing) {
      const nextName = safeDisplayName || existing.displayName;
      const nextRole: PlatformUser['role'] =
        params.isBootstrapAdmin && existing.role !== 'Administrator' ? 'Administrator' : existing.role;
      const needsUpdate = nextName !== existing.displayName || nextRole !== existing.role;

      if (needsUpdate) {
        const { error } = await sb
          .from('users')
          .update({ display_name: nextName, role: nextRole })
          .eq('uid', params.uid);
        if (error) {
          if (nextRole !== existing.role) {
            throw new Error(error.message);
          }
          console.warn('Non-blocking Supabase profile update skipped:', error.message);
        }
      }

      try {
        const { data: dirRow } = await sb
          .from('user_directory')
          .select('uid, display_name, role, active')
          .eq('uid', params.uid)
          .maybeSingle();
        if (
          !dirRow ||
          dirRow.display_name !== nextName ||
          dirRow.role !== nextRole ||
          Boolean(dirRow.active) !== existing.active
        ) {
          const { error: dirErr } = await sb.from('user_directory').upsert(
            {
              uid: params.uid,
              display_name: nextName,
              role: nextRole,
              active: existing.active,
            },
            { onConflict: 'uid' }
          );
          if (dirErr) {
            console.warn('Non-blocking user_directory sync skipped:', dirErr.message);
          }
        }
      } catch (dirErr) {
        console.warn('Non-blocking user_directory sync skipped:', dirErr);
      }

      return { ...existing, displayName: nextName, role: nextRole };
    }

    let invitedRole: PlatformUser['role'] | null = null;
    let invitedActive = true;
    let invitedUid: string | null = null;
    let invitedName: string | null = null;

    if (safeEmail.includes('@')) {
      const { data: inviteRow } = await sb
        .from('users')
        .select('uid, role, active, display_name')
        .ilike('email', safeEmail)
        .neq('uid', params.uid)
        .maybeSingle();
      if (inviteRow) {
        invitedUid = String(inviteRow.uid);
        invitedRole = inviteRow.role as PlatformUser['role'];
        invitedActive = Boolean(inviteRow.active);
        invitedName = (inviteRow.display_name as string) || null;
        await sb.from('user_directory').delete().eq('uid', invitedUid);
        await sb.from('users').delete().eq('uid', invitedUid);
      }
    }

    const role: PlatformUser['role'] = params.isBootstrapAdmin
      ? 'Administrator'
      : invitedRole || 'Annotator';
    const resolvedName =
      (params.displayName && params.displayName.trim()) ||
      invitedName ||
      safeDisplayName;

    const { data, error } = await sb
      .from('users')
      .upsert(
        {
          uid: params.uid,
          email: safeEmail,
          display_name: resolvedName.slice(0, 120) || 'Linguist',
          role,
          active: invitedActive,
        },
        { onConflict: 'uid' }
      )
      .select()
      .single();

    if (error) {
      // Handle race with handle_new_auth_user trigger or email uniqueness edge cases
      const fallback = await this.getUser(params.uid).catch(() => null);
      if (fallback) {
        return fallback;
      }
      throw new Error(error.message || 'Database operation failed: users.upsert');
    }

    const { error: dirErr } = await sb.from('user_directory').upsert(
      {
        uid: params.uid,
        display_name: resolvedName.slice(0, 120) || 'Linguist',
        role,
        active: invitedActive,
      },
      { onConflict: 'uid' }
    );
    if (dirErr) {
      console.warn('Non-blocking user_directory sync skipped:', dirErr.message);
    }
    return mapUser(data as Record<string, unknown>);
  },

  async listUsers(): Promise<PlatformUser[]> {
    const { data, error } = await client().from('users').select('*');
    return unwrap(data, error, 'users.select').map(mapUser);
  },

  async listUserDirectory(): Promise<UserDirectoryEntry[]> {
    const { data, error } = await client().from('user_directory').select('*');
    return unwrap(data, error, 'user_directory.select').map(mapUserDir);
  },

  async addDirectoryMember(params: {
    email: string;
    displayName?: string;
    role: PlatformUser['role'];
    active?: boolean;
  }): Promise<PlatformUser> {
    const sb = client();
    const safeEmail = (params.email || '').trim().toLowerCase().slice(0, 256);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    const fallbackName = safeEmail.split('@')[0] || 'Linguist';
    const hasCustomName = Boolean(params.displayName && params.displayName.trim());
    const safeDisplayName = (params.displayName?.trim() || fallbackName).slice(0, 120) || 'Linguist';
    const active = params.active ?? true;

    const { data: existingRow, error: findErr } = await sb
      .from('users')
      .select('*')
      .ilike('email', safeEmail)
      .maybeSingle();
    if (findErr) throw new Error(findErr.message);

    if (existingRow) {
      const existingUser = mapUser(existingRow as Record<string, unknown>);
      const resolvedName = hasCustomName ? safeDisplayName : existingUser.displayName || safeDisplayName;

      const { data: updatedUser, error: updErr } = await sb
        .from('users')
        .update({ display_name: resolvedName, role: params.role, active })
        .eq('uid', existingUser.uid)
        .select()
        .single();
      if (updErr) throw new Error(updErr.message);

      const { error: dirErr } = await sb.from('user_directory').upsert(
        { uid: existingUser.uid, display_name: resolvedName, role: params.role, active },
        { onConflict: 'uid' }
      );
      if (dirErr) throw new Error(dirErr.message);

      return mapUser(updatedUser as Record<string, unknown>);
    }

    const memberUid = makeId('member');
    const { data: insertedUser, error: insErr } = await sb
      .from('users')
      .insert({
        uid: memberUid,
        email: safeEmail,
        display_name: safeDisplayName,
        role: params.role,
        active,
      })
      .select()
      .single();
    if (insErr) throw new Error(insErr.message);

    const { error: dirErr } = await sb.from('user_directory').upsert(
      { uid: memberUid, display_name: safeDisplayName, role: params.role, active },
      { onConflict: 'uid' }
    );
    if (dirErr) throw new Error(dirErr.message);

    return mapUser(insertedUser as Record<string, unknown>);
  },

  async updateUserRole(
    uid: string,
    role: PlatformUser['role'],
    active: boolean,
    options?: { email?: string; displayName?: string }
  ) {
    const sb = client();
    const rawEmail = options?.email?.trim().toLowerCase().slice(0, 256);
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      throw new Error('Please enter a valid email address.');
    }

    const [existingUser, dirRes] = await Promise.all([
      this.getUser(uid),
      sb.from('user_directory').select('*').eq('uid', uid).maybeSingle(),
    ]);

    const dirRow = dirRes.data ? mapUserDir(dirRes.data as Record<string, unknown>) : null;
    const resolvedName =
      options?.displayName?.trim().slice(0, 120) ||
      dirRow?.displayName ||
      existingUser?.displayName ||
      (rawEmail ? rawEmail.split('@')[0] : 'Team Member');

    if (existingUser) {
      const userUpdates: Record<string, unknown> = { role, active };
      if (options?.displayName?.trim()) userUpdates.display_name = resolvedName;
      if (rawEmail && rawEmail !== existingUser.email.toLowerCase()) userUpdates.email = rawEmail;
      const { error } = await sb.from('users').update(userUpdates).eq('uid', uid);
      if (error) throw new Error(error.message);
    } else if (rawEmail) {
      const { error } = await sb.from('users').insert({
        uid,
        email: rawEmail,
        display_name: resolvedName,
        role,
        active,
      });
      if (error) throw new Error(error.message);
    }

    const { error: dErr } = await sb.from('user_directory').upsert(
      { uid, display_name: resolvedName, role, active },
      { onConflict: 'uid' }
    );
    if (dErr) throw new Error(dErr.message);
  },

  async updateOwnProfilePreferences(params: {
    uid: string;
    displayName: string;
    preferredLanguage?: string;
  }) {
    const sb = client();
    const safeName = params.displayName.trim().slice(0, 120) || 'Linguist';
    const updates: Record<string, unknown> = { display_name: safeName };
    if (params.preferredLanguage) updates.preferred_language = params.preferredLanguage;
    const { error } = await sb.from('users').update(updates).eq('uid', params.uid);
    if (error) throw new Error(error.message);
    const { error: dErr } = await sb
      .from('user_directory')
      .update({ display_name: safeName })
      .eq('uid', params.uid);
    if (dErr) console.warn('Non-blocking user_directory preference sync skipped:', dErr.message);
  },

  async listOrganizations(): Promise<Organization[]> {
    const { data, error } = await client().from('organizations').select('*').eq('is_shared', true);
    return unwrap(data, error, 'organizations.select').map(mapOrg);
  },

  async createOrganization(org: Omit<Organization, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('organizations').insert({
      id: org.id,
      name: org.name,
      description: org.description ?? null,
      owner_id: org.ownerId,
      is_shared: org.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async listWorkspaces(): Promise<Workspace[]> {
    const { data, error } = await client().from('workspaces').select('*').eq('is_shared', true);
    return unwrap(data, error, 'workspaces.select').map(mapWorkspace);
  },

  async createWorkspace(ws: Omit<Workspace, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('workspaces').insert({
      id: ws.id,
      name: ws.name,
      organization_id: ws.organizationId,
      description: ws.description ?? null,
      owner_id: ws.ownerId,
      is_shared: ws.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async listLanguages(): Promise<LanguageEntry[]> {
    const { data, error } = await client().from('languages').select('*');
    return unwrap(data, error, 'languages.select').map(mapLanguage);
  },

  async saveLanguage(lang: Omit<LanguageEntry, 'createdAt' | 'updatedAt'>, isNew: boolean) {
    const row = {
      id: lang.id,
      english_name: lang.englishName,
      native_name: lang.nativeName,
      iso_code: lang.isoCode,
      script: lang.script,
      supports_translation: lang.supportsTranslation,
      supports_asr: lang.supportsAsr,
      supports_tts: lang.supportsTts,
      supports_ocr: lang.supportsOcr,
      active: lang.active,
    };
    const { error } = isNew
      ? await client().from('languages').insert(row)
      : await client().from('languages').update(row).eq('id', lang.id);
    if (error) throw new Error(error.message);
  },

  async getPlatformSettings(): Promise<PlatformSettings | null> {
    const { data, error } = await client().from('settings').select('*').eq('id', 'platform').maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapSettings(data) : null;
  },

  async savePlatformSettings(settings: Omit<PlatformSettings, 'updatedAt'>) {
    const { error } = await client().from('settings').upsert({
      id: settings.id,
      ocr_max_size_mb: settings.ocrMaxSizeMb,
      video_max_size_mb: settings.videoMaxSizeMb,
      max_translation_chars: settings.maxTranslationChars,
      domain_options: settings.domainOptions,
      updated_by: settings.updatedBy ?? null,
    });
    if (error) throw new Error(error.message);
  },

  async listDatasets(): Promise<Dataset[]> {
    const { data, error } = await client()
      .from('datasets')
      .select('*')
      .eq('is_shared', true)
      .order('created_at', { ascending: false });
    return unwrap(data, error, 'datasets.select').map(mapDataset);
  },

  async createDataset(ds: Omit<Dataset, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('datasets').insert({
      id: ds.id,
      name: ds.name,
      dataset_type: ds.datasetType,
      language: ds.language,
      target_language: ds.targetLanguage ?? null,
      description: ds.description ?? null,
      record_count: ds.recordCount,
      workspace_id: ds.workspaceId ?? null,
      owner_id: ds.ownerId,
      is_shared: ds.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async updateDataset(
    datasetId: string,
    updates: Partial<Pick<Dataset, 'name' | 'language' | 'description' | 'targetLanguage' | 'isShared'>>
  ) {
    const patch: Record<string, unknown> = {};
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.language !== undefined) patch.language = updates.language;
    if (updates.description !== undefined) patch.description = updates.description;
    if (updates.targetLanguage !== undefined) patch.target_language = updates.targetLanguage;
    if (updates.isShared !== undefined) patch.is_shared = updates.isShared;
    const { error } = await client().from('datasets').update(patch).eq('id', datasetId);
    if (error) throw new Error(error.message);
  },

  async deleteDataset(id: string) {
    const { error } = await client().from('datasets').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async listDatasetVersions(datasetId?: string): Promise<DatasetVersion[]> {
    let q = client()
      .from('dataset_versions')
      .select('*')
      .eq('is_shared', true)
      .order('version_number', { ascending: false });
    if (datasetId) q = q.eq('dataset_id', datasetId);
    const { data, error } = await q;
    return unwrap(data, error, 'dataset_versions.select').map(mapDatasetVersion);
  },

  async createDatasetVersion(entry: Omit<DatasetVersion, 'createdAt'>) {
    const { error } = await client().from('dataset_versions').insert({
      id: entry.id,
      dataset_id: entry.datasetId,
      version_number: entry.versionNumber,
      summary: entry.summary,
      record_count: entry.recordCount,
      actor_id: entry.actorId,
      actor_name: entry.actorName ?? null,
      is_shared: entry.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async listDatasetRecords(datasetId?: string): Promise<DatasetRecord[]> {
    let q = client().from('dataset_records').select('*').eq('is_shared', true);
    if (datasetId) q = q.eq('dataset_id', datasetId);
    const { data, error } = await q;
    return unwrap(data, error, 'dataset_records.select').map(mapDatasetRecord);
  },

  async addDatasetRecord(record: Omit<DatasetRecord, 'createdAt' | 'updatedAt'>) {
    const sb = client();
    const { error } = await sb.from('dataset_records').insert({
      id: record.id,
      dataset_id: record.datasetId,
      dataset_type: record.datasetType,
      language: record.language,
      target_language: record.targetLanguage ?? null,
      domain: record.domain ?? null,
      quality_status: record.qualityStatus ?? null,
      payload: record.payload,
      owner_id: record.ownerId,
      is_shared: record.isShared,
    });
    if (error) throw new Error(error.message);
    await sb.rpc('adjust_dataset_record_count', { p_dataset_id: record.datasetId, p_delta: 1 });
  },

  async updateDatasetRecord(
    recordId: string,
    updates: Partial<Pick<DatasetRecord, 'domain' | 'qualityStatus' | 'payload' | 'targetLanguage'>>
  ) {
    const patch: Record<string, unknown> = {};
    if (updates.domain !== undefined) patch.domain = updates.domain;
    if (updates.qualityStatus !== undefined) patch.quality_status = updates.qualityStatus;
    if (updates.payload !== undefined) patch.payload = updates.payload;
    if (updates.targetLanguage !== undefined) patch.target_language = updates.targetLanguage;
    const { error } = await client().from('dataset_records').update(patch).eq('id', recordId);
    if (error) throw new Error(error.message);
  },

  async deleteDatasetRecord(recordId: string, datasetId: string) {
    const sb = client();
    const { error } = await sb.from('dataset_records').delete().eq('id', recordId);
    if (error) throw new Error(error.message);
    await sb.rpc('adjust_dataset_record_count', { p_dataset_id: datasetId, p_delta: -1 });
  },

  async listProjects(): Promise<Project[]> {
    const { data, error } = await client()
      .from('projects')
      .select('*')
      .eq('is_shared', true)
      .order('created_at', { ascending: false });
    return unwrap(data, error, 'projects.select').map(mapProject);
  },

  async createProject(proj: Omit<Project, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('projects').insert({
      id: proj.id,
      title: proj.title,
      description: proj.description ?? null,
      workspace_id: proj.workspaceId,
      dataset_id: proj.datasetId,
      annotation_type: proj.annotationType,
      source_language: proj.sourceLanguage,
      target_language: proj.targetLanguage ?? null,
      task_count: proj.taskCount,
      status: proj.status,
      annotator_ids: proj.annotatorIds ?? [],
      reviewer_ids: proj.reviewerIds ?? [],
      superchecker_ids: proj.supercheckerIds ?? [],
      owner_id: proj.ownerId,
      is_shared: proj.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async updateProject(
    projectId: string,
    updates: Partial<
      Pick<
        Project,
        | 'title'
        | 'description'
        | 'status'
        | 'taskCount'
        | 'annotatorIds'
        | 'reviewerIds'
        | 'supercheckerIds'
        | 'targetLanguage'
      >
    >
  ) {
    const patch: Record<string, unknown> = {};
    if (updates.title !== undefined) patch.title = updates.title;
    if (updates.description !== undefined) patch.description = updates.description;
    if (updates.status !== undefined) patch.status = updates.status;
    if (updates.taskCount !== undefined) patch.task_count = updates.taskCount;
    if (updates.annotatorIds !== undefined) patch.annotator_ids = updates.annotatorIds;
    if (updates.reviewerIds !== undefined) patch.reviewer_ids = updates.reviewerIds;
    if (updates.supercheckerIds !== undefined) patch.superchecker_ids = updates.supercheckerIds;
    if (updates.targetLanguage !== undefined) patch.target_language = updates.targetLanguage;
    const { error } = await client().from('projects').update(patch).eq('id', projectId);
    if (error) throw new Error(error.message);
  },

  async deleteProject(projectId: string) {
    const { error } = await client().from('projects').delete().eq('id', projectId);
    if (error) throw new Error(error.message);
  },

  async listTasks(projectId?: string): Promise<Task[]> {
    let q = client()
      .from('tasks')
      .select('*')
      .eq('is_shared', true)
      .order('updated_at', { ascending: false });
    if (projectId) q = q.eq('project_id', projectId);
    const { data, error } = await q;
    return unwrap(data, error, 'tasks.select').map(mapTask);
  },

  async getTask(taskId: string): Promise<Task | null> {
    const { data, error } = await client().from('tasks').select('*').eq('id', taskId).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapTask(data) : null;
  },

  async getDatasetRecord(recordId: string): Promise<DatasetRecord | null> {
    const { data, error } = await client().from('dataset_records').select('*').eq('id', recordId).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapDatasetRecord(data) : null;
  },

  async createTask(task: Omit<Task, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('tasks').insert({
      id: task.id,
      project_id: task.projectId,
      dataset_id: task.datasetId,
      record_id: task.recordId,
      annotation_type: task.annotationType,
      source_language: task.sourceLanguage,
      target_language: task.targetLanguage ?? null,
      status: task.status,
      assigned_to: task.assignedTo ?? null,
      reviewer_id: task.reviewerId ?? null,
      superchecker_id: task.supercheckerId ?? null,
      draft_data: task.draftData ?? null,
      submitted_data: task.submittedData ?? null,
      review_data: task.reviewData ?? null,
      supercheck_data: task.supercheckData ?? null,
      revision_count: task.revisionCount,
      owner_id: task.ownerId,
      is_shared: task.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async updateTask(
    taskId: string,
    updates: Partial<
      Pick<
        Task,
        | 'status'
        | 'assignedTo'
        | 'reviewerId'
        | 'supercheckerId'
        | 'draftData'
        | 'submittedData'
        | 'reviewData'
        | 'supercheckData'
        | 'revisionCount'
      >
    >
  ) {
    const patch: Record<string, unknown> = {};
    if (updates.status !== undefined) patch.status = updates.status;
    if (updates.assignedTo !== undefined) patch.assigned_to = updates.assignedTo;
    if (updates.reviewerId !== undefined) patch.reviewer_id = updates.reviewerId;
    if (updates.supercheckerId !== undefined) patch.superchecker_id = updates.supercheckerId;
    if (updates.draftData !== undefined) patch.draft_data = updates.draftData;
    if (updates.submittedData !== undefined) patch.submitted_data = updates.submittedData;
    if (updates.reviewData !== undefined) patch.review_data = updates.reviewData;
    if (updates.supercheckData !== undefined) patch.supercheck_data = updates.supercheckData;
    if (updates.revisionCount !== undefined) patch.revision_count = updates.revisionCount;
    const { error } = await client().from('tasks').update(patch).eq('id', taskId);
    if (error) throw new Error(error.message);
  },

  async deleteTask(taskId: string) {
    const { error } = await client().from('tasks').delete().eq('id', taskId);
    if (error) throw new Error(error.message);
  },

  async listAnnotations(taskId?: string): Promise<AnnotationEntry[]> {
    let q = client().from('annotations').select('*').eq('is_shared', true);
    if (taskId) q = q.eq('task_id', taskId);
    const { data, error } = await q;
    return unwrap(data, error, 'annotations.select').map(mapAnnotation);
  },

  async createAnnotation(entry: Omit<AnnotationEntry, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('annotations').insert({
      id: entry.id,
      task_id: entry.taskId,
      project_id: entry.projectId,
      record_id: entry.recordId,
      annotation_type: entry.annotationType,
      author_id: entry.authorId,
      author_name: entry.authorName ?? null,
      version: entry.version,
      payload: entry.payload,
      status: entry.status,
      is_shared: entry.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async listReviews(taskId?: string): Promise<ReviewEntry[]> {
    let q = client().from('reviews').select('*').eq('is_shared', true);
    if (taskId) q = q.eq('task_id', taskId);
    const { data, error } = await q;
    return unwrap(data, error, 'reviews.select').map(mapReview);
  },

  async createReview(entry: Omit<ReviewEntry, 'createdAt'>) {
    const { error } = await client().from('reviews').insert({
      id: entry.id,
      task_id: entry.taskId,
      project_id: entry.projectId,
      annotation_id: entry.annotationId ?? null,
      reviewer_id: entry.reviewerId,
      reviewer_name: entry.reviewerName ?? null,
      decision: entry.decision,
      comment: entry.comment ?? null,
      final_rating: entry.finalRating ?? null,
      is_shared: entry.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async listSuperchecks(taskId?: string): Promise<SupercheckEntry[]> {
    let q = client().from('superchecks').select('*').eq('is_shared', true);
    if (taskId) q = q.eq('task_id', taskId);
    const { data, error } = await q;
    return unwrap(data, error, 'superchecks.select').map(mapSupercheck);
  },

  async createSupercheck(entry: Omit<SupercheckEntry, 'createdAt'>) {
    const { error } = await client().from('superchecks').insert({
      id: entry.id,
      task_id: entry.taskId,
      project_id: entry.projectId,
      superchecker_id: entry.supercheckerId,
      superchecker_name: entry.supercheckerName ?? null,
      decision: entry.decision,
      comment: entry.comment ?? null,
      is_shared: entry.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async listProcessingJobs(userId: string, toolType?: ProcessingJob['toolType']): Promise<ProcessingJob[]> {
    let q = client()
      .from('processing_jobs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (toolType) q = q.eq('tool_type', toolType);
    const { data, error } = await q;
    return unwrap(data, error, 'processing_jobs.select').map(mapJob);
  },

  async createProcessingJob(job: Omit<ProcessingJob, 'createdAt'>) {
    const { error } = await client().from('processing_jobs').insert({
      id: job.id,
      tool_type: job.toolType,
      user_id: job.userId,
      source_language: job.sourceLanguage,
      target_language: job.targetLanguage ?? null,
      status: job.status,
      input_summary: job.inputSummary ?? null,
      output_summary: job.outputSummary ?? null,
      result_payload: job.resultPayload ?? null,
      file_id: job.fileId ?? null,
      error_message: job.errorMessage ?? null,
    });
    if (error) throw new Error(error.message);
  },

  async listFiles(): Promise<FileMetadata[]> {
    const { data, error } = await client().from('files').select('*').eq('is_shared', true);
    return unwrap(data, error, 'files.select').map(mapFile);
  },

  async createFileMetadata(file: Omit<FileMetadata, 'createdAt'>) {
    const { error } = await client().from('files').insert({
      id: file.id,
      file_name: file.fileName,
      original_name: file.originalName,
      mime_type: file.mimeType,
      size_bytes: file.sizeBytes,
      category: file.category,
      storage_key: file.storageKey,
      download_url: file.downloadUrl,
      dataset_id: file.datasetId ?? null,
      uploaded_by: file.uploadedBy,
      is_shared: file.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async deleteFileMetadata(fileId: string) {
    const { error } = await client().from('files').delete().eq('id', fileId);
    if (error) throw new Error(error.message);
  },

  async listNotifications(userId: string): Promise<NotificationItem[]> {
    const { data, error } = await client()
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return unwrap(data, error, 'notifications.select').map(mapNotification);
  },

  async createNotification(item: Omit<NotificationItem, 'createdAt'>) {
    const { error } = await client().from('notifications').insert({
      id: item.id,
      user_id: item.userId,
      title: item.title,
      message: item.message,
      category: item.category ?? null,
      read: item.read,
      link_path: item.linkPath ?? null,
    });
    if (error) throw new Error(error.message);
  },

  async markNotificationRead(id: string) {
    const { error } = await client().from('notifications').update({ read: true }).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async listAuditLogs(actorId?: string): Promise<AuditLog[]> {
    let q = client().from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100);
    if (actorId) q = q.eq('actor_id', actorId);
    const { data, error } = await q;
    return unwrap(data, error, 'audit_logs.select').map(mapAudit);
  },

  async logAudit(entry: Omit<AuditLog, 'id' | 'createdAt'>) {
    const id = makeId('audit');
    try {
      const { error } = await client().from('audit_logs').insert({
        id,
        actor_id: entry.actorId,
        actor_name: entry.actorName ?? null,
        actor_role: entry.actorRole,
        action: entry.action,
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        details: entry.details ?? null,
      });
      if (error) {
        console.warn('Audit log write skipped:', error.message);
      }
    } catch (err) {
      console.warn('Audit log write skipped:', err);
    }
  },

  async listDictionaryEntries(): Promise<DictionaryEntry[]> {
    const { data, error } = await client()
      .from('dictionary_entries')
      .select('*')
      .eq('is_shared', true)
      .order('word', { ascending: true });
    return unwrap(data, error, 'dictionary_entries.select').map(mapDict);
  },

  async createDictionaryEntry(entry: Omit<DictionaryEntry, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('dictionary_entries').insert({
      id: entry.id,
      word: entry.word,
      language: entry.language,
      target_language: entry.targetLanguage ?? null,
      part_of_speech: entry.partOfSpeech,
      meaning: entry.meaning,
      translation: entry.translation ?? null,
      example_sentence: entry.exampleSentence ?? null,
      domain: entry.domain ?? null,
      owner_id: entry.ownerId,
      is_shared: entry.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async updateDictionaryEntry(
    id: string,
    updates: Partial<
      Pick<
        DictionaryEntry,
        'word' | 'language' | 'targetLanguage' | 'partOfSpeech' | 'meaning' | 'translation' | 'exampleSentence' | 'domain' | 'isShared'
      >
    >
  ) {
    const patch: Record<string, unknown> = {};
    if (updates.word !== undefined) patch.word = updates.word;
    if (updates.language !== undefined) patch.language = updates.language;
    if (updates.targetLanguage !== undefined) patch.target_language = updates.targetLanguage;
    if (updates.partOfSpeech !== undefined) patch.part_of_speech = updates.partOfSpeech;
    if (updates.meaning !== undefined) patch.meaning = updates.meaning;
    if (updates.translation !== undefined) patch.translation = updates.translation;
    if (updates.exampleSentence !== undefined) patch.example_sentence = updates.exampleSentence;
    if (updates.domain !== undefined) patch.domain = updates.domain;
    if (updates.isShared !== undefined) patch.is_shared = updates.isShared;
    const { error } = await client().from('dictionary_entries').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async deleteDictionaryEntry(id: string) {
    const { error } = await client().from('dictionary_entries').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async listSavedPhrases(userId: string): Promise<SavedPhrase[]> {
    const { data, error } = await client()
      .from('saved_phrases')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return unwrap(data, error, 'saved_phrases.select').map(mapPhrase);
  },

  async createSavedPhrase(entry: Omit<SavedPhrase, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('saved_phrases').insert({
      id: entry.id,
      user_id: entry.userId,
      source_language: entry.sourceLanguage,
      target_language: entry.targetLanguage,
      source_text: entry.sourceText,
      translated_text: entry.translatedText,
      category: entry.category ?? null,
      notes: entry.notes ?? null,
    });
    if (error) throw new Error(error.message);
  },

  async updateSavedPhrase(
    id: string,
    updates: Partial<Pick<SavedPhrase, 'sourceLanguage' | 'targetLanguage' | 'sourceText' | 'translatedText' | 'category' | 'notes'>>
  ) {
    const patch: Record<string, unknown> = {};
    if (updates.sourceLanguage !== undefined) patch.source_language = updates.sourceLanguage;
    if (updates.targetLanguage !== undefined) patch.target_language = updates.targetLanguage;
    if (updates.sourceText !== undefined) patch.source_text = updates.sourceText;
    if (updates.translatedText !== undefined) patch.translated_text = updates.translatedText;
    if (updates.category !== undefined) patch.category = updates.category;
    if (updates.notes !== undefined) patch.notes = updates.notes;
    const { error } = await client().from('saved_phrases').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async deleteSavedPhrase(id: string) {
    const { error } = await client().from('saved_phrases').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async listLanguageResources(category?: ResourceCategory): Promise<LanguageResource[]> {
    let q = client()
      .from('language_resources')
      .select('*')
      .eq('is_shared', true)
      .order('created_at', { ascending: false });
    if (category) q = q.eq('category', category);
    const { data, error } = await q;
    return unwrap(data, error, 'language_resources.select').map(mapResource);
  },

  async createLanguageResource(entry: Omit<LanguageResource, 'createdAt' | 'updatedAt'>) {
    const { error } = await client().from('language_resources').insert({
      id: entry.id,
      title: entry.title,
      category: entry.category,
      language: entry.language,
      script: entry.script ?? null,
      content: entry.content,
      translation: entry.translation ?? null,
      media_url: entry.mediaUrl ?? null,
      author_name: entry.authorName ?? null,
      owner_id: entry.ownerId,
      is_shared: entry.isShared,
    });
    if (error) throw new Error(error.message);
  },

  async updateLanguageResource(
    id: string,
    updates: Partial<
      Pick<LanguageResource, 'title' | 'category' | 'language' | 'script' | 'content' | 'translation' | 'mediaUrl' | 'authorName' | 'isShared'>
    >
  ) {
    const patch: Record<string, unknown> = {};
    if (updates.title !== undefined) patch.title = updates.title;
    if (updates.category !== undefined) patch.category = updates.category;
    if (updates.language !== undefined) patch.language = updates.language;
    if (updates.script !== undefined) patch.script = updates.script;
    if (updates.content !== undefined) patch.content = updates.content;
    if (updates.translation !== undefined) patch.translation = updates.translation;
    if (updates.mediaUrl !== undefined) patch.media_url = updates.mediaUrl;
    if (updates.authorName !== undefined) patch.author_name = updates.authorName;
    if (updates.isShared !== undefined) patch.is_shared = updates.isShared;
    const { error } = await client().from('language_resources').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async deleteLanguageResource(id: string) {
    const { error } = await client().from('language_resources').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async listJagoMessages(userId: string, sessionId?: string): Promise<JagoMessage[]> {
    let q = client()
      .from('jago_messages')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (sessionId) q = q.eq('session_id', sessionId);
    const { data, error } = await q;
    return unwrap(data, error, 'jago_messages.select').map(mapJago);
  },

  async createJagoMessage(msg: Omit<JagoMessage, 'createdAt'>) {
    const { error } = await client().from('jago_messages').insert({
      id: msg.id,
      session_id: msg.sessionId,
      user_id: msg.userId,
      language: msg.language,
      role: msg.role,
      text: msg.text,
    });
    if (error) throw new Error(error.message);
  },

  async deleteJagoMessage(id: string) {
    const { error } = await client().from('jago_messages').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};

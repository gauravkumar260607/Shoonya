import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  increment,
} from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import { isEffectiveSupabaseBackend } from '../lib/supabase.ts';
import { supabaseDbService } from './supabaseDbService.ts';
import { handleFirestoreError, OperationType } from '../lib/firestoreError.ts';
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

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}-${ts}-${rand}`;
}

function cleanValue(val: unknown): unknown {
  if (val === undefined) return undefined;
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((item) => cleanValue(item)).filter((item) => item !== undefined);
  }
  // Preserve Firestore FieldValue sentinels (serverTimestamp, increment) and Date/Timestamp instances
  const proto = Object.getPrototypeOf(val);
  if (proto !== Object.prototype && proto !== null) {
    return val;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    const cleaned = cleanValue(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

function clean<T extends Record<string, unknown>>(obj: T): T {
  return cleanValue(obj) as T;
}

function toSortMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    return (val as { seconds: number }).seconds * 1000;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const ms = new Date(val).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

const firestoreDbService = {
  // Users & Directory
  async getUser(uid: string): Promise<PlatformUser | null> {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      return snap.exists() ? (snap.data() as PlatformUser) : null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  },

  async upsertOwnProfile(params: {
    uid: string;
    email: string;
    displayName: string;
    isBootstrapAdmin: boolean;
  }): Promise<PlatformUser> {
    const safeEmail = (params.email || '').trim().toLowerCase().slice(0, 256);
    const fallbackName = safeEmail.includes('@') ? safeEmail.split('@')[0] : 'Linguist';
    const safeDisplayName = (params.displayName || fallbackName || 'Linguist').trim().slice(0, 120) || 'Linguist';

    const ref = doc(db, 'users', params.uid);
    let existing;
    try {
      existing = await getDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${params.uid}`);
    }

    if (existing.exists()) {
      const data = existing.data() as PlatformUser;
      const nextName = safeDisplayName || data.displayName;
      const nextRole: PlatformUser['role'] =
        params.isBootstrapAdmin && data.role !== 'Administrator' ? 'Administrator' : data.role;
      const needsProfileUpdate = nextName !== data.displayName || nextRole !== data.role;

      if (needsProfileUpdate) {
        try {
          await updateDoc(ref, {
            displayName: nextName,
            role: nextRole,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('Non-blocking profile sync skipped:', err);
        }
      }

      try {
        const dirRef = doc(db, 'user_directory', params.uid);
        const dirSnap = await getDoc(dirRef);
        const dirData = dirSnap.exists() ? (dirSnap.data() as UserDirectoryEntry) : null;
        if (!dirData || dirData.displayName !== nextName || dirData.role !== nextRole || dirData.active !== data.active) {
          await setDoc(
            dirRef,
            {
              uid: params.uid,
              displayName: nextName,
              role: nextRole,
              active: data.active,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      } catch (dirErr) {
        console.warn('Non-blocking user_directory sync skipped:', dirErr);
      }

      return { ...data, displayName: nextName, role: nextRole };
    }

    let invitedRole: PlatformUser['role'] | null = null;
    let invitedActive = true;
    let invitedUid: string | null = null;
    let invitedDisplayName: string | null = null;

    if (safeEmail.includes('@')) {
      try {
        const inviteSnap = await getDoc(doc(db, 'user_invites', safeEmail));
        if (inviteSnap.exists()) {
          const inviteData = inviteSnap.data() as {
            uid?: string;
            displayName?: string;
            role?: PlatformUser['role'];
            active?: boolean;
          };
          if (inviteData.role) invitedRole = inviteData.role;
          if (typeof inviteData.active === 'boolean') invitedActive = inviteData.active;
          if (inviteData.uid) invitedUid = inviteData.uid;
          if (inviteData.displayName) invitedDisplayName = inviteData.displayName;
        }
      } catch (inviteErr) {
        console.warn('Invite lookup skipped:', inviteErr);
      }
    }

    try {
      const role: PlatformUser['role'] = params.isBootstrapAdmin
        ? 'Administrator'
        : invitedRole || 'Annotator';
      const resolvedDisplayName =
        (params.displayName && params.displayName.trim()) ||
        invitedDisplayName ||
        safeDisplayName;
      const newUser: PlatformUser = {
        uid: params.uid,
        email: safeEmail,
        displayName: resolvedDisplayName.slice(0, 120) || 'Linguist',
        role,
        active: invitedActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, newUser);
      try {
        await setDoc(doc(db, 'user_directory', params.uid), {
          uid: params.uid,
          displayName: newUser.displayName,
          role,
          active: invitedActive,
          updatedAt: serverTimestamp(),
        });
      } catch (dirErr) {
        console.warn('Non-blocking user_directory create skipped:', dirErr);
      }

      if (safeEmail.includes('@')) {
        if (invitedUid && invitedUid !== params.uid) {
          await deleteDoc(doc(db, 'user_directory', invitedUid)).catch(() => {});
          await deleteDoc(doc(db, 'users', invitedUid)).catch(() => {});
        }
        if (invitedRole !== null || invitedUid !== null) {
          await deleteDoc(doc(db, 'user_invites', safeEmail)).catch(() => {});
        }
      }

      return newUser;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${params.uid}`);
    }
  },

  async listUsers(): Promise<PlatformUser[]> {
    try {
      const snap = await getDocs(collection(db, 'users'));
      return snap.docs.map((d) => d.data() as PlatformUser);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  },

  async listUserDirectory(): Promise<UserDirectoryEntry[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'user_directory'), where('active', 'in', [true, false]))
      );
      return snap.docs.map((d) => d.data() as UserDirectoryEntry);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'user_directory');
    }
  },

  async addDirectoryMember(params: {
    email: string;
    displayName?: string;
    role: PlatformUser['role'];
    active?: boolean;
  }): Promise<PlatformUser> {
    const safeEmail = (params.email || '').trim().toLowerCase().slice(0, 256);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    const fallbackName = safeEmail.split('@')[0] || 'Linguist';
    const hasCustomName = Boolean(params.displayName && params.displayName.trim());
    const safeDisplayName = (params.displayName?.trim() || fallbackName).slice(0, 120) || 'Linguist';
    const active = params.active ?? true;

    try {
      const existingSnap = await getDocs(
        query(collection(db, 'users'), where('email', '==', safeEmail), limit(1))
      );

      if (!existingSnap.empty) {
        const existingDoc = existingSnap.docs[0];
        const existingData = existingDoc.data() as PlatformUser;
        const uid = existingData.uid || existingDoc.id;
        const resolvedName = hasCustomName ? safeDisplayName : existingData.displayName || safeDisplayName;

        await updateDoc(doc(db, 'users', uid), {
          displayName: resolvedName,
          role: params.role,
          active,
          updatedAt: serverTimestamp(),
        });

        const dirRef = doc(db, 'user_directory', uid);
        const dirSnap = await getDoc(dirRef);
        if (dirSnap.exists()) {
          await updateDoc(dirRef, {
            displayName: resolvedName,
            role: params.role,
            active,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(dirRef, {
            uid,
            displayName: resolvedName,
            role: params.role,
            active,
            updatedAt: serverTimestamp(),
          });
        }

        const inviteRef = doc(db, 'user_invites', safeEmail);
        const inviteSnap = await getDoc(inviteRef);
        if (uid.startsWith('member-') || inviteSnap.exists()) {
          await setDoc(inviteRef, {
            uid,
            email: safeEmail,
            displayName: resolvedName,
            role: params.role,
            active,
            updatedAt: serverTimestamp(),
          });
        }

        return {
          ...existingData,
          uid,
          email: safeEmail,
          displayName: resolvedName,
          role: params.role,
          active,
        };
      }

      const memberUid = makeId('member');
      const newUser: PlatformUser = {
        uid: memberUid,
        email: safeEmail,
        displayName: safeDisplayName,
        role: params.role,
        active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'users', memberUid), newUser);
      await setDoc(doc(db, 'user_directory', memberUid), {
        uid: memberUid,
        displayName: safeDisplayName,
        role: params.role,
        active,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'user_invites', safeEmail), {
        uid: memberUid,
        email: safeEmail,
        displayName: safeDisplayName,
        role: params.role,
        active,
        updatedAt: serverTimestamp(),
      });

      return newUser;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${safeEmail}`);
    }
  },

  async updateUserRole(
    uid: string,
    role: PlatformUser['role'],
    active: boolean,
    options?: { email?: string; displayName?: string }
  ) {
    try {
      const userRef = doc(db, 'users', uid);
      const dirRef = doc(db, 'user_directory', uid);
      const [userSnap, dirSnap] = await Promise.all([getDoc(userRef), getDoc(dirRef)]);

      const rawEmail = options?.email?.trim().toLowerCase().slice(0, 256);
      if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        throw new Error('Please enter a valid email address.');
      }

      const existingUser = userSnap.exists() ? (userSnap.data() as PlatformUser) : null;
      const existingDir = dirSnap.exists() ? (dirSnap.data() as UserDirectoryEntry) : null;
      const resolvedName =
        options?.displayName?.trim().slice(0, 120) ||
        existingDir?.displayName ||
        existingUser?.displayName ||
        (rawEmail ? rawEmail.split('@')[0] : 'Team Member');

      if (userSnap.exists()) {
        const userUpdates: Record<string, unknown> = {
          role,
          active,
          updatedAt: serverTimestamp(),
        };
        if (options?.displayName?.trim()) {
          userUpdates.displayName = resolvedName;
        }
        if (rawEmail && rawEmail !== existingUser?.email?.toLowerCase()) {
          userUpdates.email = rawEmail;
        }
        await updateDoc(userRef, userUpdates);

        const targetEmail = rawEmail || existingUser?.email?.toLowerCase();
        if (targetEmail && targetEmail.includes('@')) {
          const inviteRef = doc(db, 'user_invites', targetEmail);
          const inviteSnap = await getDoc(inviteRef);
          if (uid.startsWith('member-') || inviteSnap.exists()) {
            await setDoc(inviteRef, {
              uid,
              email: targetEmail,
              displayName: resolvedName,
              role,
              active,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } else if (rawEmail) {
        await setDoc(userRef, {
          uid,
          email: rawEmail,
          displayName: resolvedName,
          role,
          active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'user_invites', rawEmail), {
          uid,
          email: rawEmail,
          displayName: resolvedName,
          role,
          active,
          updatedAt: serverTimestamp(),
        });
      }

      if (dirSnap.exists()) {
        await updateDoc(dirRef, {
          ...(options?.displayName?.trim() ? { displayName: resolvedName } : {}),
          role,
          active,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(dirRef, {
          uid,
          displayName: resolvedName,
          role,
          active,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `user_directory/${uid}`);
    }
  },

  async updateOwnProfilePreferences(params: {
    uid: string;
    displayName: string;
    preferredLanguage?: string;
  }) {
    try {
      const updates: Record<string, unknown> = {
        displayName: params.displayName,
        updatedAt: serverTimestamp(),
      };
      if (params.preferredLanguage) {
        updates.preferredLanguage = params.preferredLanguage;
      }
      await updateDoc(doc(db, 'users', params.uid), updates);
      await updateDoc(doc(db, 'user_directory', params.uid), {
        displayName: params.displayName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
    }
  },

  // Organizations & Workspaces
  async listOrganizations(): Promise<Organization[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'organizations'), where('isShared', '==', true))
      );
      return snap.docs.map((d) => d.data() as Organization);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'organizations');
    }
  },

  async createOrganization(org: Omit<Organization, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'organizations', org.id),
        clean({ ...org, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `organizations/${org.id}`);
    }
  },

  async listWorkspaces(): Promise<Workspace[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'workspaces'), where('isShared', '==', true))
      );
      return snap.docs.map((d) => d.data() as Workspace);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'workspaces');
    }
  },

  async createWorkspace(ws: Omit<Workspace, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'workspaces', ws.id),
        clean({ ...ws, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${ws.id}`);
    }
  },

  // Languages
  async listLanguages(): Promise<LanguageEntry[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'languages'), where('active', 'in', [true, false]))
      );
      return snap.docs.map((d) => d.data() as LanguageEntry);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'languages');
    }
  },

  async saveLanguage(lang: Omit<LanguageEntry, 'createdAt' | 'updatedAt'>, isNew: boolean) {
    try {
      const ref = doc(db, 'languages', lang.id);
      if (isNew) {
        await setDoc(
          ref,
          clean({
            ...lang,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        const { id: _id, ...updates } = lang;
        await updateDoc(
          ref,
          clean({
            ...updates,
            updatedAt: serverTimestamp(),
          })
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `languages/${lang.id}`);
    }
  },

  // Settings
  async getPlatformSettings(): Promise<PlatformSettings | null> {
    try {
      const snap = await getDoc(doc(db, 'settings', 'platform'));
      return snap.exists() ? (snap.data() as PlatformSettings) : null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'settings/platform');
    }
  },

  async savePlatformSettings(settings: Omit<PlatformSettings, 'updatedAt'>) {
    try {
      const ref = doc(db, 'settings', settings.id);
      const existing = await getDoc(ref);
      if (existing.exists()) {
        const { id: _id, ...updates } = settings;
        await updateDoc(ref, clean({ ...updates, updatedAt: serverTimestamp() }));
      } else {
        await setDoc(ref, clean({ ...settings, updatedAt: serverTimestamp() }));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `settings/${settings.id}`);
    }
  },

  // Datasets & Records
  async listDatasets(): Promise<Dataset[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'datasets'), where('isShared', '==', true))
      );
      return snap.docs
        .map((d) => d.data() as Dataset)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'datasets');
    }
  },

  async createDataset(ds: Omit<Dataset, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'datasets', ds.id),
        clean({ ...ds, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `datasets/${ds.id}`);
    }
  },

  async updateDataset(
    datasetId: string,
    updates: Partial<Pick<Dataset, 'name' | 'language' | 'description' | 'targetLanguage' | 'isShared'>>
  ) {
    try {
      await updateDoc(
        doc(db, 'datasets', datasetId),
        clean({ ...updates, updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `datasets/${datasetId}`);
    }
  },

  async deleteDataset(id: string) {
    try {
      await deleteDoc(doc(db, 'datasets', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `datasets/${id}`);
    }
  },

  async listDatasetVersions(datasetId?: string): Promise<DatasetVersion[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'dataset_versions'), where('isShared', '==', true))
      );
      const all = snap.docs
        .map((d) => d.data() as DatasetVersion)
        .sort((a, b) => b.versionNumber - a.versionNumber || toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      return datasetId ? all.filter((v) => v.datasetId === datasetId) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'dataset_versions');
    }
  },

  async createDatasetVersion(entry: Omit<DatasetVersion, 'createdAt'>) {
    try {
      await setDoc(
        doc(db, 'dataset_versions', entry.id),
        clean({ ...entry, createdAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `dataset_versions/${entry.id}`);
    }
  },

  async listDatasetRecords(datasetId?: string): Promise<DatasetRecord[]> {
    try {
      const q = query(collection(db, 'dataset_records'), where('isShared', '==', true));
      const snap = await getDocs(q);
      const all = snap.docs.map((d) => d.data() as DatasetRecord);
      return datasetId ? all.filter((r) => r.datasetId === datasetId) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'dataset_records');
    }
  },

  async addDatasetRecord(record: Omit<DatasetRecord, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'dataset_records', record.id),
        clean({ ...record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
      await updateDoc(doc(db, 'datasets', record.datasetId), {
        recordCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `dataset_records/${record.id}`);
    }
  },

  async updateDatasetRecord(
    recordId: string,
    updates: Partial<Pick<DatasetRecord, 'domain' | 'qualityStatus' | 'payload' | 'targetLanguage'>>
  ) {
    try {
      await updateDoc(
        doc(db, 'dataset_records', recordId),
        clean({ ...updates, updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `dataset_records/${recordId}`);
    }
  },

  async deleteDatasetRecord(recordId: string, datasetId: string) {
    try {
      await deleteDoc(doc(db, 'dataset_records', recordId));
      await updateDoc(doc(db, 'datasets', datasetId), {
        recordCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `dataset_records/${recordId}`);
    }
  },

  // Projects
  async listProjects(): Promise<Project[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'projects'), where('isShared', '==', true))
      );
      return snap.docs
        .map((d) => d.data() as Project)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'projects');
    }
  },

  async createProject(proj: Omit<Project, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'projects', proj.id),
        clean({ ...proj, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `projects/${proj.id}`);
    }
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
    try {
      await updateDoc(
        doc(db, 'projects', projectId),
        clean({ ...updates, updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
    }
  },

  async deleteProject(projectId: string) {
    try {
      await deleteDoc(doc(db, 'projects', projectId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
    }
  },

  // Tasks
  async listTasks(projectId?: string): Promise<Task[]> {
    try {
      const q = query(collection(db, 'tasks'), where('isShared', '==', true));
      const snap = await getDocs(q);
      const all = snap.docs
        .map((d) => d.data() as Task)
        .sort((a, b) => toSortMillis(b.updatedAt || b.createdAt) - toSortMillis(a.updatedAt || a.createdAt));
      return projectId ? all.filter((t) => t.projectId === projectId) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'tasks');
    }
  },

  async getTask(taskId: string): Promise<Task | null> {
    try {
      const snap = await getDoc(doc(db, 'tasks', taskId));
      return snap.exists() ? (snap.data() as Task) : null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `tasks/${taskId}`);
    }
  },

  async getDatasetRecord(recordId: string): Promise<DatasetRecord | null> {
    try {
      const snap = await getDoc(doc(db, 'dataset_records', recordId));
      return snap.exists() ? (snap.data() as DatasetRecord) : null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `dataset_records/${recordId}`);
    }
  },

  async createTask(task: Omit<Task, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'tasks', task.id),
        clean({ ...task, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tasks/${task.id}`);
    }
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
    try {
      await updateDoc(
        doc(db, 'tasks', taskId),
        clean({ ...updates, updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${taskId}`);
    }
  },

  async deleteTask(taskId: string) {
    try {
      await deleteDoc(doc(db, 'tasks', taskId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
    }
  },

  // Annotations, Reviews, Superchecks
  async listAnnotations(taskId?: string): Promise<AnnotationEntry[]> {
    try {
      const q = query(collection(db, 'annotations'), where('isShared', '==', true));
      const snap = await getDocs(q);
      const all = snap.docs.map((d) => d.data() as AnnotationEntry);
      return taskId ? all.filter((a) => a.taskId === taskId) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'annotations');
    }
  },

  async createAnnotation(entry: Omit<AnnotationEntry, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'annotations', entry.id),
        clean({ ...entry, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `annotations/${entry.id}`);
    }
  },

  async listReviews(taskId?: string): Promise<ReviewEntry[]> {
    try {
      const q = query(collection(db, 'reviews'), where('isShared', '==', true));
      const snap = await getDocs(q);
      const all = snap.docs.map((d) => d.data() as ReviewEntry);
      return taskId ? all.filter((r) => r.taskId === taskId) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'reviews');
    }
  },

  async createReview(entry: Omit<ReviewEntry, 'createdAt'>) {
    try {
      await setDoc(
        doc(db, 'reviews', entry.id),
        clean({ ...entry, createdAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reviews/${entry.id}`);
    }
  },

  async listSuperchecks(taskId?: string): Promise<SupercheckEntry[]> {
    try {
      const q = query(collection(db, 'superchecks'), where('isShared', '==', true));
      const snap = await getDocs(q);
      const all = snap.docs.map((d) => d.data() as SupercheckEntry);
      return taskId ? all.filter((s) => s.taskId === taskId) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'superchecks');
    }
  },

  async createSupercheck(entry: Omit<SupercheckEntry, 'createdAt'>) {
    try {
      await setDoc(
        doc(db, 'superchecks', entry.id),
        clean({ ...entry, createdAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `superchecks/${entry.id}`);
    }
  },

  // Processing Jobs
  async listProcessingJobs(userId: string, toolType?: ProcessingJob['toolType']): Promise<ProcessingJob[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'processing_jobs'), where('userId', '==', userId))
      );
      const items = snap.docs
        .map((d) => d.data() as ProcessingJob)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      return (toolType ? items.filter((i) => i.toolType === toolType) : items).slice(0, 50);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'processing_jobs');
    }
  },

  async createProcessingJob(job: Omit<ProcessingJob, 'createdAt'>) {
    try {
      await setDoc(
        doc(db, 'processing_jobs', job.id),
        clean({ ...job, createdAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `processing_jobs/${job.id}`);
    }
  },

  // Files
  async listFiles(): Promise<FileMetadata[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'files'), where('isShared', '==', true))
      );
      return snap.docs.map((d) => d.data() as FileMetadata);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'files');
    }
  },

  async createFileMetadata(file: Omit<FileMetadata, 'createdAt'>) {
    try {
      await setDoc(
        doc(db, 'files', file.id),
        clean({ ...file, createdAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `files/${file.id}`);
    }
  },

  async deleteFileMetadata(fileId: string) {
    try {
      await deleteDoc(doc(db, 'files', fileId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `files/${fileId}`);
    }
  },

  // Notifications
  async listNotifications(userId: string): Promise<NotificationItem[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'notifications'), where('userId', '==', userId))
      );
      return snap.docs.map((d) => d.data() as NotificationItem);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'notifications');
    }
  },

  async createNotification(item: Omit<NotificationItem, 'createdAt'>) {
    try {
      await setDoc(
        doc(db, 'notifications', item.id),
        clean({ ...item, createdAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `notifications/${item.id}`);
    }
  },

  async markNotificationRead(id: string) {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  },

  // Audit Logs
  async listAuditLogs(actorId?: string): Promise<AuditLog[]> {
    try {
      const q = actorId
        ? query(collection(db, 'audit_logs'), where('actorId', '==', actorId))
        : query(collection(db, 'audit_logs'), limit(100));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => d.data() as AuditLog)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'audit_logs');
    }
  },

  async logAudit(entry: Omit<AuditLog, 'id' | 'createdAt'>) {
    const id = makeId('audit');
    try {
      await setDoc(
        doc(db, 'audit_logs', id),
        clean({ id, ...entry, createdAt: serverTimestamp() })
      );
    } catch (err) {
      console.warn('Audit log write skipped:', err);
    }
  },

  // Dictionary Entries
  async listDictionaryEntries(): Promise<DictionaryEntry[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'dictionary_entries'), where('isShared', '==', true))
      );
      return snap.docs
        .map((d) => d.data() as DictionaryEntry)
        .sort((a, b) => a.word.localeCompare(b.word));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'dictionary_entries');
    }
  },

  async createDictionaryEntry(entry: Omit<DictionaryEntry, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'dictionary_entries', entry.id),
        clean({ ...entry, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `dictionary_entries/${entry.id}`);
    }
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
    try {
      await updateDoc(
        doc(db, 'dictionary_entries', id),
        clean({ ...updates, updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `dictionary_entries/${id}`);
    }
  },

  async deleteDictionaryEntry(id: string) {
    try {
      await deleteDoc(doc(db, 'dictionary_entries', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `dictionary_entries/${id}`);
    }
  },

  // Saved Phrases (Per-User Phrasebook)
  async listSavedPhrases(userId: string): Promise<SavedPhrase[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'saved_phrases'), where('userId', '==', userId))
      );
      return snap.docs
        .map((d) => d.data() as SavedPhrase)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'saved_phrases');
    }
  },

  async createSavedPhrase(entry: Omit<SavedPhrase, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'saved_phrases', entry.id),
        clean({ ...entry, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `saved_phrases/${entry.id}`);
    }
  },

  async updateSavedPhrase(
    id: string,
    updates: Partial<Pick<SavedPhrase, 'sourceLanguage' | 'targetLanguage' | 'sourceText' | 'translatedText' | 'category' | 'notes'>>
  ) {
    try {
      await updateDoc(
        doc(db, 'saved_phrases', id),
        clean({ ...updates, updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `saved_phrases/${id}`);
    }
  },

  async deleteSavedPhrase(id: string) {
    try {
      await deleteDoc(doc(db, 'saved_phrases', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `saved_phrases/${id}`);
    }
  },

  // Language Resources (Learn & Preserve Archive)
  async listLanguageResources(category?: ResourceCategory): Promise<LanguageResource[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'language_resources'), where('isShared', '==', true))
      );
      const all = snap.docs
        .map((d) => d.data() as LanguageResource)
        .sort((a, b) => toSortMillis(b.createdAt) - toSortMillis(a.createdAt));
      return category ? all.filter((r) => r.category === category) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'language_resources');
    }
  },

  async createLanguageResource(entry: Omit<LanguageResource, 'createdAt' | 'updatedAt'>) {
    try {
      await setDoc(
        doc(db, 'language_resources', entry.id),
        clean({ ...entry, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `language_resources/${entry.id}`);
    }
  },

  async updateLanguageResource(
    id: string,
    updates: Partial<
      Pick<LanguageResource, 'title' | 'category' | 'language' | 'script' | 'content' | 'translation' | 'mediaUrl' | 'authorName' | 'isShared'>
    >
  ) {
    try {
      await updateDoc(
        doc(db, 'language_resources', id),
        clean({ ...updates, updatedAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `language_resources/${id}`);
    }
  },

  async deleteLanguageResource(id: string) {
    try {
      await deleteDoc(doc(db, 'language_resources', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `language_resources/${id}`);
    }
  },

  // Jago AI Chat History
  async listJagoMessages(userId: string, sessionId?: string): Promise<JagoMessage[]> {
    try {
      const snap = await getDocs(
        query(collection(db, 'jago_messages'), where('userId', '==', userId))
      );
      const all = snap.docs
        .map((d) => d.data() as JagoMessage)
        .sort((a, b) => toSortMillis(a.createdAt) - toSortMillis(b.createdAt));
      return sessionId ? all.filter((m) => m.sessionId === sessionId) : all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'jago_messages');
    }
  },

  async createJagoMessage(msg: Omit<JagoMessage, 'createdAt'>) {
    try {
      await setDoc(
        doc(db, 'jago_messages', msg.id),
        clean({ ...msg, createdAt: serverTimestamp() })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `jago_messages/${msg.id}`);
    }
  },

  async deleteJagoMessage(id: string) {
    try {
      await deleteDoc(doc(db, 'jago_messages', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `jago_messages/${id}`);
    }
  },
};

export const dbService: typeof firestoreDbService = new Proxy(firestoreDbService, {
  get(_target, prop) {
    const active = isEffectiveSupabaseBackend() ? supabaseDbService : firestoreDbService;
    const value = Reflect.get(active, prop, active);
    return typeof value === 'function' ? value.bind(active) : value;
  },
});

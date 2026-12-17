import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Building2, FolderTree, Users, Shield, Plus, CheckCircle2, UserPlus, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { StatusText } from '../components/StatusText.tsx';
import type {
  Organization,
  Workspace,
  UserDirectoryEntry,
  PlatformUser,
  UserRole,
} from '../types/platform.ts';

const ROLE_MATRIX: Array<{
  role: UserRole;
  description: string;
  capabilities: string[];
}> = [
  {
    role: 'Administrator',
    description: 'Full platform governance, org/workspace management, language registry, and workflow overrides.',
    capabilities: [
      'Create organizations, workspaces, projects & task pools',
      'Assign user roles & activate/deactivate accounts',
      'Manage languages, file limits & domain taxonomy',
      'Access all review, supercheck, and export pipelines',
    ],
  },
  {
    role: 'Annotator',
    description: 'Linguist & field contributor running Adivaani tools and Shoonya annotation tasks.',
    capabilities: [
      'Pull pending tasks and save/submit annotations',
      'Run all 6 Adivaani language processing tools',
      'Upload datasets and contribute corpus records',
      'Revise tasks flagged as Revision Required',
    ],
  },
  {
    role: 'Reviewer',
    description: 'Senior linguist validating submitted annotations for accuracy and guidelines compliance.',
    capabilities: [
      'Inspect submitted task payloads & history',
      'Approve, Reject, or request Revisions with feedback',
      'Verify Semantic Textual Similarity (0–4) final ratings',
      'Escalate verified tasks into Supercheck',
    ],
  },
  {
    role: 'Superchecker',
    description: 'Lead quality auditor performing final sign-off on reviewed tasks before corpus export.',
    capabilities: [
      'Audit tasks in Under Review status',
      'Compare original source, annotator submission & reviewer notes',
      'Issue final Approved or Rejected locks',
      'Export gold-standard verified corpora',
    ],
  },
];

export const UsersPage: React.FC = () => {
  const { firebaseUser, profile, effectiveRole, previewRole, setPreviewRole, refreshSharedData } = useAuth();
  const isAdmin = effectiveRole === 'Administrator';
  const isAdminInPreview = profile?.role === 'Administrator' && !isAdmin;

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [directory, setDirectory] = useState<UserDirectoryEntry[]>([]);
  const [fullUsers, setFullUsers] = useState<Record<string, PlatformUser>>({});

  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<UserRole>('Annotator');
  const [addingMember, setAddingMember] = useState(false);

  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [editingEmailUid, setEditingEmailUid] = useState<string | null>(null);
  const [editingEmailValue, setEditingEmailValue] = useState('');

  const [orgName, setOrgName] = useState('');
  const [orgDesc, setOrgDesc] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsOrgId, setWsOrgId] = useState('');
  const [wsDesc, setWsDesc] = useState('');

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [o, w, dir] = await Promise.all([
        dbService.listOrganizations(),
        dbService.listWorkspaces(),
        dbService.listUserDirectory(),
      ]);
      setOrgs(o);
      setWorkspaces(w);
      setDirectory(dir);
      if (o.length > 0) {
        setWsOrgId((prev) => prev || o[0].id);
      }

      if (isAdmin) {
        const usersList = await dbService.listUsers();
        const map: Record<string, PlatformUser> = {};
        for (const u of usersList) map[u.uid] = u;
        setFullUsers(map);
      } else if (profile) {
        setFullUsers({ [profile.uid]: profile });
      }
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to load user governance data.'));
    }
  }, [isAdmin, profile]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const mergedDirectory = useMemo(() => {
    const byUid = new Map<string, UserDirectoryEntry>();
    for (const d of directory) {
      byUid.set(d.uid, d);
    }
    for (const u of Object.values(fullUsers)) {
      if (!byUid.has(u.uid)) {
        byUid.set(u.uid, {
          uid: u.uid,
          displayName: u.displayName,
          role: u.role,
          active: u.active,
          updatedAt: u.updatedAt,
        });
      }
    }
    return Array.from(byUid.values()).sort((a, b) => {
      if (a.uid === firebaseUser?.uid) return -1;
      if (b.uid === firebaseUser?.uid) return 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [directory, fullUsers, firebaseUser?.uid]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin || !memberEmail.trim()) return;
    setErr(null);
    setMsg(null);
    setAddingMember(true);
    try {
      const saved = await dbService.addDirectoryMember({
        email: memberEmail.trim(),
        displayName: memberName.trim() || undefined,
        role: memberRole,
        active: true,
      });
      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Added Team Directory Member',
        entityType: 'user',
        entityId: saved.uid,
        details: `email=${saved.email}, role=${saved.role}`,
      });
      setMemberEmail('');
      setMemberName('');
      setMemberRole('Annotator');
      setMsg(
        `Saved ${saved.email} as ${saved.role}. When they sign in with this email, their assigned role applies automatically.`
      );
      await loadAll();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to add member to team directory.'));
    } finally {
      setAddingMember(false);
    }
  };

  const handleSaveInlineEmail = async (u: UserDirectoryEntry) => {
    if (!firebaseUser || !isAdmin || !editingEmailValue.trim()) return;
    setErr(null);
    setMsg(null);
    setUpdatingUid(u.uid);
    try {
      await dbService.updateUserRole(u.uid, u.role, u.active, {
        email: editingEmailValue.trim(),
        displayName: u.displayName,
      });
      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Updated User Email',
        entityType: 'user',
        entityId: u.uid,
        details: `email=${editingEmailValue.trim().toLowerCase()}`,
      });
      setEditingEmailUid(null);
      setEditingEmailValue('');
      setMsg(`Saved email for ${u.displayName}.`);
      await loadAll();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to save user email.'));
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !orgName.trim()) return;
    setErr(null);
    setMsg(null);
    try {
      const id = makeId('org');
      await dbService.createOrganization({
        id,
        name: orgName.trim(),
        description: orgDesc.trim(),
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Created Organization',
        entityType: 'organization',
        entityId: id,
        details: orgName.trim(),
      });
      setOrgName('');
      setOrgDesc('');
      setMsg('Organization created.');
      await loadAll();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to create organization.'));
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !wsName.trim() || !wsOrgId) return;
    setErr(null);
    setMsg(null);
    try {
      const id = makeId('ws');
      await dbService.createWorkspace({
        id,
        name: wsName.trim(),
        organizationId: wsOrgId,
        description: wsDesc.trim(),
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Created Workspace',
        entityType: 'workspace',
        entityId: id,
        details: wsName.trim(),
      });
      setWsName('');
      setWsDesc('');
      setMsg('Workspace created.');
      await loadAll();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to create workspace.'));
    }
  };

  const handleUpdateUser = async (uid: string, role: UserRole, active: boolean) => {
    if (!firebaseUser || !isAdmin) return;
    setErr(null);
    setMsg(null);
    setUpdatingUid(uid);
    try {
      await dbService.updateUserRole(uid, role, active);
      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Updated User Role/Status',
        entityType: 'user',
        entityId: uid,
        details: `role=${role}, active=${active}`,
      });
      const targetLabel = fullUsers[uid]?.email || directory.find((d) => d.uid === uid)?.displayName || uid;
      setMsg(`Updated ${targetLabel} to ${role} (${active ? 'Active' : 'Inactive'}).`);
      await loadAll();
      if (uid === firebaseUser.uid) {
        await refreshSharedData();
      }
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to update user role.'));
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Users, Organizations &amp; Workspaces</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Manage organizational hierarchy, project workspaces, and role-based access control across Shoonya teams.
        </p>
      </div>

      {isAdminInPreview && (
        <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
          <span>
            Role Preview mode is active ({previewRole}). Switch back to Administrator to manage team members and roles.
          </span>
          <button
            type="button"
            onClick={() => setPreviewRole(null)}
            className="px-2.5 py-1 rounded-md bg-amber-700 text-white font-semibold hover:bg-amber-800"
          >
            Exit Preview Mode
          </button>
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {/* User Directory & Role Assignment */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Team Directory ({mergedDirectory.length})</h2>
          </div>
          {!isAdmin && (
            <span className="text-xs text-slate-500">Read-only view (Administrator required to edit roles)</span>
          )}
        </div>

        {isAdmin && (
          <form
            onSubmit={handleAddMember}
            className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <UserPlus className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Add or Pre-Assign Team Member by Email</span>
            </div>
            <div className="grid sm:grid-cols-12 gap-2">
              <input
                required
                type="email"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="member@organization.org"
                aria-label="Member email address"
                className="sm:col-span-5 text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="text"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Display Name (optional)"
                aria-label="Member display name"
                className="sm:col-span-3 text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                aria-label="Initial role for new member"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as UserRole)}
                className="sm:col-span-2 text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Annotator">Annotator</option>
                <option value="Reviewer">Reviewer</option>
                <option value="Superchecker">Superchecker</option>
                <option value="Administrator">Administrator</option>
              </select>
              <button
                type="submit"
                disabled={addingMember}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingMember ? 'Saving...' : 'Add Email'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Existing users are updated immediately. New email addresses are added to the directory and automatically receive this role on first sign-in.
            </p>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Member</th>
                <th className="py-2 pr-4 font-medium">Email / UID</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                {isAdmin && <th className="py-2 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {mergedDirectory.map((u) => {
                const full = fullUsers[u.uid];
                const isSelf = u.uid === firebaseUser?.uid;
                const isBusy = updatingUid === u.uid;
                const isEditingEmail = editingEmailUid === u.uid;
                return (
                  <tr key={u.uid}>
                    <td className="py-2.5 pr-4 font-semibold">
                      {u.displayName}{' '}
                      {isSelf && <span className="text-[11px] font-normal text-blue-700">(You)</span>}
                      {u.uid.startsWith('member-') && (
                        <span className="ml-1.5 text-[10px] font-normal text-slate-500">(Invited)</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500">
                      {isEditingEmail && isAdmin ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="email"
                            value={editingEmailValue}
                            onChange={(e) => setEditingEmailValue(e.target.value)}
                            placeholder="member@organization.org"
                            className="font-sans text-xs px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-48"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveInlineEmail(u)}
                            className="font-sans px-2 py-1 rounded bg-blue-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmailUid(null);
                              setEditingEmailValue('');
                            }}
                            className="font-sans px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span>{full?.email || u.uid}</span>
                          {isAdmin && (
                            <button
                              type="button"
                              title={full?.email ? 'Edit email' : 'Attach email'}
                              onClick={() => {
                                setEditingEmailUid(u.uid);
                                setEditingEmailValue(full?.email || '');
                              }}
                              className="font-sans inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              <Mail className="w-3 h-3" />
                              <span>{full?.email ? 'Edit' : 'Add email'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      {isAdmin ? (
                        <select
                          aria-label={`Role for ${u.displayName}`}
                          disabled={isBusy}
                          value={u.role}
                          onChange={(e) =>
                            handleUpdateUser(u.uid, e.target.value as UserRole, u.active)
                          }
                          className="text-xs px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                        >
                          <option value="Administrator">Administrator</option>
                          <option value="Annotator">Annotator</option>
                          <option value="Reviewer">Reviewer</option>
                          <option value="Superchecker">Superchecker</option>
                        </select>
                      ) : (
                        <span className="font-medium">{u.role}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      <StatusText status={u.active ? 'Active' : 'Archived'} />
                    </td>
                    {isAdmin && (
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          onClick={() => handleUpdateUser(u.uid, u.role, !u.active)}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                        >
                          {isBusy ? 'Saving...' : u.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Organizations & Workspaces */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Organizations ({orgs.length})</h2>
          </div>

          {isAdmin && (
            <form onSubmit={handleCreateOrg} className="space-y-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex gap-2">
                <input
                  required
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="New Organization Name"
                  className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <input
                type="text"
                value={orgDesc}
                onChange={(e) => setOrgDesc(e.target.value)}
                placeholder="Organization mission or regional focus..."
                className="w-full text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </form>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {orgs.map((o) => (
              <div key={o.id} className="py-2.5">
                <div className="text-xs font-semibold">{o.name}</div>
                {o.description && <div className="text-[11px] text-slate-500 mt-0.5">{o.description}</div>}
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">{o.id}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FolderTree className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Workspaces ({workspaces.length})</h2>
          </div>

          {isAdmin && (
            <form onSubmit={handleCreateWorkspace} className="space-y-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="grid sm:grid-cols-2 gap-2">
                <input
                  required
                  type="text"
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  placeholder="New Workspace Name"
                  className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <select
                  value={wsOrgId}
                  onChange={(e) => setWsOrgId(e.target.value)}
                  className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      Org: {o.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={wsDesc}
                  onChange={(e) => setWsDesc(e.target.value)}
                  placeholder="Workspace scope & assigned language families..."
                  className="flex-1 text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {workspaces.map((w) => {
              const parentOrg = orgs.find((o) => o.id === w.organizationId);
              return (
                <div key={w.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{w.name}</span>
                    <span className="text-[11px] text-slate-500">{parentOrg?.name || w.organizationId}</span>
                  </div>
                  {w.description && <div className="text-[11px] text-slate-500 mt-0.5">{w.description}</div>}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Role Permission Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <h2 className="text-sm font-semibold">Shoonya Role-Based Access Control Matrix</h2>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {ROLE_MATRIX.map((r) => (
            <div
              key={r.role}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.role}</div>
              <p className="text-[11px] text-slate-500">{r.description}</p>
              <ul className="space-y-1 pt-1">
                {r.capabilities.map((cap) => (
                  <li key={cap} className="flex items-start gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

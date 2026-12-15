import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Download, Trash2, Archive, Globe, Layers, Search, Loader2, Edit3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { StatusText } from '../components/StatusText.tsx';
import { ANNOTATION_TYPE_META } from '../types/platform.ts';
import type {
  AnnotationType,
  Dataset,
  Project,
  Task,
  UserDirectoryEntry,
  Workspace,
} from '../types/platform.ts';

export const ProjectsPage: React.FC = () => {
  const { firebaseUser, profile, effectiveRole, languages, refreshSharedData } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightedProjectId = searchParams.get('id') || '';

  const [projects, setProjects] = useState<Project[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserDirectoryEntry[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [workspaceId, setWorkspaceId] = useState('');
  const [datasetId, setDatasetId] = useState('');
  const [annotationType, setAnnotationType] = useState<AnnotationType>('ContextualSentenceVerificationDomain');
  const [sourceLanguage, setSourceLanguage] = useState('Gondi');
  const [targetLanguage, setTargetLanguage] = useState('Hindi');
  const [taskCount, setTaskCount] = useState<string>('5');
  const [annotatorId, setAnnotatorId] = useState('');
  const [reviewerId, setReviewerId] = useState('');
  const [supercheckerId, setSupercheckerId] = useState('');

  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);
  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [editingProj, setEditingProj] = useState<Project | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editTargetLang, setEditTargetLang] = useState('');
  const [editStatus, setEditStatus] = useState<Project['status']>('Published');
  const [editAnnotatorId, setEditAnnotatorId] = useState('');
  const [editReviewerId, setEditReviewerId] = useState('');
  const [editSupercheckerId, setEditSupercheckerId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  const hasInitializedDefaults = useRef(false);

  const loadAll = useCallback(async () => {
    try {
      const [p, d, w, t, u] = await Promise.all([
        dbService.listProjects(),
        dbService.listDatasets(),
        dbService.listWorkspaces(),
        dbService.listTasks(),
        dbService.listUserDirectory(),
      ]);
      setProjects(p);
      setDatasets(d);
      setWorkspaces(w);
      setTasks(t);
      setUsers(u);

      if (!hasInitializedDefaults.current) {
        hasInitializedDefaults.current = true;
        if (w.length > 0) {
          setWorkspaceId((prev) => prev || w[0].id);
        }
        if (d.length > 0) {
          const withRecords = d.find((item) => item.recordCount > 0) || d[0];
          setDatasetId((prev) => prev || withRecords.id);
        }
        if (firebaseUser) {
          setAnnotatorId((prev) => prev || firebaseUser.uid);
          setReviewerId((prev) => prev || firebaseUser.uid);
          setSupercheckerId((prev) => prev || firebaseUser.uid);
        }
      } else {
        setWorkspaceId((prev) => (w.some((x) => x.id === prev) ? prev : w[0]?.id || ''));
        setDatasetId((prev) =>
          d.some((x) => x.id === prev) ? prev : (d.find((x) => x.recordCount > 0) || d[0])?.id || ''
        );
      }
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to load projects.'));
    }
  }, [firebaseUser]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isAdmin = effectiveRole === 'Administrator';
  const selectedDataset = datasets.find((d) => d.id === datasetId);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);

    if (!firebaseUser) {
      setErr('You must be signed in as an Administrator to publish a project.');
      return;
    }
    if (!title.trim()) {
      setErr('Please enter a project title.');
      return;
    }
    if (!workspaceId) {
      setErr('No workspace is selected. Create a workspace in Team & Roles first.');
      return;
    }
    if (!datasetId) {
      setErr('No dataset is selected. Create a dataset with records in Datasets first.');
      return;
    }

    const parsedCount = Number.parseInt(taskCount, 10);
    const desiredCount = Number.isFinite(parsedCount) && parsedCount >= 1 ? Math.min(100, parsedCount) : 5;

    setCreating(true);
    try {
      const recs = await dbService.listDatasetRecords(datasetId);
      if (recs.length === 0) {
        setErr(
          `Dataset "${selectedDataset?.name || datasetId}" has 0 records. Add at least 1 record in Datasets (or choose another dataset with records) before publishing and generating tasks.`
        );
        return;
      }

      const selectedRecs = recs.slice(0, desiredCount);
      const projId = makeId('proj');
      const cleanTitle = title.trim().slice(0, 200);
      const cleanDesc = description.trim().slice(0, 1500);

      await dbService.createProject({
        id: projId,
        title: cleanTitle,
        description: cleanDesc,
        workspaceId,
        datasetId,
        annotationType,
        sourceLanguage,
        targetLanguage,
        taskCount: selectedRecs.length,
        status: 'Published',
        annotatorIds: annotatorId ? [annotatorId] : [],
        reviewerIds: reviewerId ? [reviewerId] : [],
        supercheckerIds: supercheckerId ? [supercheckerId] : [],
        ownerId: firebaseUser.uid,
        isShared: true,
      });

      // Automatically generate tasks from dataset records
      let createdTasks = 0;
      for (const rec of selectedRecs) {
        await dbService.createTask({
          id: makeId('task'),
          projectId: projId,
          datasetId,
          recordId: rec.id,
          annotationType,
          sourceLanguage,
          targetLanguage,
          status: annotatorId ? 'Assigned' : 'Pending',
          assignedTo: annotatorId || undefined,
          reviewerId: reviewerId || undefined,
          supercheckerId: supercheckerId || undefined,
          revisionCount: 0,
          ownerId: firebaseUser.uid,
          isShared: true,
        });
        createdTasks++;
      }

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Created Project & Generated Tasks',
        entityType: 'project',
        entityId: projId,
        details: `${cleanTitle} (${createdTasks} tasks)`,
      });

      setTitle('');
      setDescription('');
      setTaskCount('5');
      setShowCreate(false);
      setMsg(`Published project "${cleanTitle}" and generated ${createdTasks} tasks.`);
      await Promise.all([refreshSharedData(), loadAll()]);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to publish project and generate tasks.'));
    } finally {
      setCreating(false);
    }
  };

  const handleGenerateMoreTasks = async (proj: Project) => {
    if (!firebaseUser) return;
    setErr(null);
    setMsg(null);
    setBusyProjectId(proj.id);
    try {
      const pTasks = tasks.filter((t) => t.projectId === proj.id);
      const existingRecIds = new Set(pTasks.map((t) => t.recordId));
      const recs = await dbService.listDatasetRecords(proj.datasetId);
      const missing = recs.filter((r) => !existingRecIds.has(r.id));
      if (missing.length === 0) {
        setMsg(
          recs.length === 0
            ? `Dataset ${proj.datasetId} currently has 0 records. Add records in Datasets first.`
            : `All ${recs.length} records in this dataset already have generated tasks.`
        );
        return;
      }
      const defaultAnnotator = proj.annotatorIds?.[0];
      for (const rec of missing) {
        await dbService.createTask({
          id: makeId('task'),
          projectId: proj.id,
          datasetId: proj.datasetId,
          recordId: rec.id,
          annotationType: proj.annotationType,
          sourceLanguage: proj.sourceLanguage,
          targetLanguage: proj.targetLanguage,
          status: defaultAnnotator ? 'Assigned' : 'Pending',
          assignedTo: defaultAnnotator || undefined,
          reviewerId: proj.reviewerIds?.[0] || undefined,
          supercheckerId: proj.supercheckerIds?.[0] || undefined,
          revisionCount: 0,
          ownerId: firebaseUser.uid,
          isShared: true,
        });
      }
      await dbService.updateProject(proj.id, { taskCount: pTasks.length + missing.length });
      setMsg(`Generated ${missing.length} new tasks for ${proj.title}.`);
      await Promise.all([refreshSharedData(), loadAll()]);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to sync project tasks.'));
    } finally {
      setBusyProjectId(null);
    }
  };

  const handleToggleStatus = async (proj: Project) => {
    setErr(null);
    setMsg(null);
    setBusyProjectId(proj.id);
    try {
      const nextStatus = proj.status === 'Published' ? 'Archived' : 'Published';
      await dbService.updateProject(proj.id, { status: nextStatus });
      setMsg(`Project "${proj.title}" marked as ${nextStatus}.`);
      await Promise.all([refreshSharedData(), loadAll()]);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to update project status.'));
    } finally {
      setBusyProjectId(null);
    }
  };

  const openEditModal = (proj: Project) => {
    setEditingProj(proj);
    setEditTitle(proj.title);
    setEditDesc(proj.description || '');
    setEditTargetLang(proj.targetLanguage || '');
    setEditStatus(proj.status);
    setEditAnnotatorId(proj.annotatorIds?.[0] || '');
    setEditReviewerId(proj.reviewerIds?.[0] || '');
    setEditSupercheckerId(proj.supercheckerIds?.[0] || '');
  };

  const handleSaveProjectEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProj || !editTitle.trim()) return;
    setBusyProjectId(editingProj.id);
    try {
      await dbService.updateProject(editingProj.id, {
        title: editTitle.trim().slice(0, 200),
        description: editDesc.trim().slice(0, 1500),
        targetLanguage: editTargetLang || undefined,
        status: editStatus,
        annotatorIds: editAnnotatorId ? [editAnnotatorId] : [],
        reviewerIds: editReviewerId ? [editReviewerId] : [],
        supercheckerIds: editSupercheckerId ? [editSupercheckerId] : [],
      });
      showToast(`Updated project "${editTitle.trim()}".`, 'success');
      setEditingProj(null);
      await Promise.all([refreshSharedData(), loadAll()]);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to update project.'));
    } finally {
      setBusyProjectId(null);
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteTarget) return;
    const proj = deleteTarget;
    setErr(null);
    setMsg(null);
    setBusyProjectId(proj.id);
    try {
      const pTasks = tasks.filter((t) => t.projectId === proj.id);
      for (const task of pTasks) {
        await dbService.deleteTask(task.id);
      }
      await dbService.deleteProject(proj.id);
      if (highlightedProjectId === proj.id) {
        setSearchParams({});
      }
      setMsg(`Deleted project "${proj.title}" and ${pTasks.length} linked tasks.`);
      showToast(`Deleted project "${proj.title}".`, 'success');
      setDeleteTarget(null);
      await Promise.all([refreshSharedData(), loadAll()]);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to delete project.'));
    } finally {
      setBusyProjectId(null);
    }
  };

  const handleDownloadProjectData = (proj: Project) => {
    const projTasks = tasks.filter((t) => t.projectId === proj.id);
    const payload = {
      project: proj,
      exportedAt: new Date().toISOString(),
      tasks: projTasks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.id}_export.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = projects.filter((p) => {
    if (highlightedProjectId && p.id !== highlightedProjectId) return false;
    if (statusFilter !== 'All' && p.status !== statusFilter) return false;
    if (search.trim() && !p.title.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Project Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure annotation projects, bind Shoonya datasets, assign QA teams, and export verified data.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setErr(null);
              setShowCreate((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Project</span>
          </button>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {showCreate && isAdmin && (
        <form
          onSubmit={handleCreateProject}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">New Shoonya Annotation Project</h2>
            {selectedDataset && (
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Selected Dataset: {selectedDataset.recordCount} records available
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              required
              type="text"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Project Title"
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={workspaceId}
              onChange={(e) => setWorkspaceId(e.target.value)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {workspaces.length === 0 && <option value="">No workspaces found</option>}
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  Workspace: {w.name}
                </option>
              ))}
            </select>
            <select
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {datasets.length === 0 && <option value="">No datasets found</option>}
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  Dataset: {d.name} ({d.datasetType} · {d.recordCount} records)
                </option>
              ))}
            </select>
            <select
              value={annotationType}
              onChange={(e) => setAnnotationType(e.target.value as AnnotationType)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {Object.entries(ANNOTATION_TYPE_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <select
              value={sourceLanguage}
              onChange={(e) => setSourceLanguage(e.target.value)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {languages.map((l) => (
                <option key={l.id} value={l.englishName}>
                  Source: {l.englishName}
                </option>
              ))}
            </select>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Target: None / Monolingual</option>
              {languages.map((l) => (
                <option key={l.id} value={l.englishName}>
                  Target: {l.englishName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Initial Task Count</label>
              <input
                type="number"
                min={1}
                max={100}
                value={taskCount}
                onChange={(e) => setTaskCount(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Assign Annotator</label>
              <select
                value={annotatorId}
                onChange={(e) => setAnnotatorId(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Unassigned (Pending Pool)</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Assign Reviewer</label>
              <select
                value={reviewerId}
                onChange={(e) => setReviewerId(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Unassigned (Queue Pool)</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Assign Superchecker</label>
              <select
                value={supercheckerId}
                onChange={(e) => setSupercheckerId(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Unassigned (Queue Pool)</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <input
            type="text"
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Annotation guidelines & project notes..."
            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />

          {selectedDataset && selectedDataset.recordCount === 0 && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>This dataset currently has 0 records. Tasks are generated from dataset records.</span>
              <Link to={`/datasets?type=${selectedDataset.datasetType}`} className="font-semibold underline whitespace-nowrap">
                Add Records →
              </Link>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={() => setShowCreate(false)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold disabled:opacity-60"
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{creating ? 'Publishing & Generating Tasks...' : 'Publish & Generate Tasks'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter projects..."
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>
          {highlightedProjectId && (
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="text-xs text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Show All Projects
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
          {['All', 'Published', 'Draft', 'Archived'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded-md font-medium ${statusFilter === st ? 'bg-white dark:bg-slate-800 shadow-sm' : 'text-slate-500'}`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {filtered.map((proj) => {
          const pTasks = tasks.filter((t) => t.projectId === proj.id);
          const approvedCount = pTasks.filter((t) => t.status === 'Approved').length;
          const pct = pTasks.length > 0 ? Math.round((approvedCount / pTasks.length) * 100) : 0;
          const isBusy = busyProjectId === proj.id;

          return (
            <div
              key={proj.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <h3 className="text-sm font-semibold">{proj.title}</h3>
                    <StatusText status={proj.status} />
                  </div>
                  <p className="text-xs text-slate-500">{proj.description}</p>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 pt-1">
                    <span>{ANNOTATION_TYPE_META[proj.annotationType]?.label || proj.annotationType}</span>
                    <span>·</span>
                    <span>{proj.sourceLanguage}{proj.targetLanguage ? ` → ${proj.targetLanguage}` : ''}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{pTasks.length} tasks ({approvedCount} approved)</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleGenerateMoreTasks(proj)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Sync Tasks</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleStatus(proj)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        {proj.status === 'Published' ? <Archive className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                        <span>{proj.status === 'Published' ? 'Archive' : 'Publish'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditModal(proj)}
                        aria-label={`Edit ${proj.title}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(proj)}
                        aria-label={`Delete ${proj.title}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadProjectData(proj)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export</span>
                  </button>
                </div>
              </div>

              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-blue-700 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
            No projects match the current filter.
          </div>
        )}
      </div>

      {editingProj && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProjectEdit}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xl"
          >
            <h2 className="text-sm font-display font-bold">Edit Project</h2>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Project Title</label>
              <input
                required
                maxLength={200}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as Project['status'])}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Published">Published</option>
                  <option value="Draft">Draft</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Target Language</label>
                <select
                  value={editTargetLang}
                  onChange={(e) => setEditTargetLang(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Monolingual / None</option>
                  {languages.map((l) => (
                    <option key={l.id} value={l.englishName}>
                      {l.englishName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Annotator</label>
                <select
                  value={editAnnotatorId}
                  onChange={(e) => setEditAnnotatorId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Reviewer</label>
                <select
                  value={editReviewerId}
                  onChange={(e) => setEditReviewerId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Superchecker</label>
                <select
                  value={editSupercheckerId}
                  onChange={(e) => setEditSupercheckerId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Description</label>
              <textarea
                rows={2}
                maxLength={1500}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProj(null)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyProjectId === editingProj.id}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 text-white disabled:opacity-50"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete project and tasks?"
        message={`Delete "${deleteTarget?.title}" along with all linked annotation tasks? This action cannot be undone.`}
        confirmLabel="Delete Project"
        danger
        loading={!!busyProjectId && busyProjectId === deleteTarget?.id}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteProject}
      />
    </div>
  );
};

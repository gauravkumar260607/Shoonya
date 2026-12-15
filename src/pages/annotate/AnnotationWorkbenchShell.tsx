import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Save, Send, History, DownloadCloud, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { dbService, makeId } from '../../services/dbService.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import { StatusText } from '../../components/StatusText.tsx';
import { ANNOTATION_TYPE_META } from '../../types/platform.ts';
import type { AnnotationType, Task, DatasetRecord, AnnotationEntry } from '../../types/platform.ts';

interface Props {
  annotationType: AnnotationType;
  renderEditor: (ctx: {
    task: Task;
    record: DatasetRecord;
    draft: Record<string, unknown>;
    setDraft: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
    readOnly: boolean;
  }) => React.ReactNode;
}

export const AnnotationWorkbenchShell: React.FC<Props> = ({ annotationType, renderEditor }) => {
  const { taskId } = useParams<{ taskId?: string }>();
  const navigate = useNavigate();
  const { firebaseUser, profile } = useAuth();
  const meta = ANNOTATION_TYPE_META[annotationType];

  const [tasks, setTasks] = useState<Task[]>([]);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [record, setRecord] = useState<DatasetRecord | null>(null);
  const [history, setHistory] = useState<AnnotationEntry[]>([]);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const all = await dbService.listTasks();
      const matching = all.filter((t) => t.annotationType === annotationType);
      setTasks(matching);

      const chosen =
        (taskId ? matching.find((t) => t.id === taskId) : null) ||
        matching.find((t) => t.assignedTo === firebaseUser?.uid && !['Approved', 'Rejected'].includes(t.status)) ||
        matching[0] ||
        null;

      setActiveTask(chosen);
      if (chosen) {
        const [rec, anns] = await Promise.all([
          dbService.getDatasetRecord(chosen.recordId),
          dbService.listAnnotations(chosen.id),
        ]);
        setRecord(rec);
        setHistory(anns.sort((a, b) => b.version - a.version));
        setDraft(
          chosen.draftData ||
            chosen.submittedData ||
            (rec?.payload ? { ...rec.payload, domain: rec.domain || '', qualityStatus: rec.qualityStatus || 'Unchecked' } : {})
        );
      } else {
        setRecord(null);
        setHistory([]);
        setDraft({});
      }
    } catch (err) {
      console.error('Failed to load annotation tasks:', err);
    } finally {
      setLoading(false);
    }
  }, [annotationType, taskId, firebaseUser]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handlePullTask = async () => {
    if (!firebaseUser) return;
    const pending = tasks.find((t) => t.status === 'Pending');
    if (!pending) {
      setMessage({ type: 'error', text: 'No Pending tasks available to pull for this annotation type.' });
      return;
    }
    try {
      await dbService.updateTask(pending.id, {
        status: 'Assigned',
        assignedTo: firebaseUser.uid,
      });
      setMessage({ type: 'success', text: `Pulled task ${pending.id} into your queue.` });
      navigate(`${meta.route}/${pending.id}`);
      await loadTasks();
    } catch (err) {
      setMessage({ type: 'error', text: formatErrorMessage(err, 'Could not pull task.') });
    }
  };

  const handleSaveDraft = async () => {
    if (!activeTask || !firebaseUser) return;
    setSaving(true);
    setMessage(null);
    try {
      if (activeTask.status === 'Pending' && !activeTask.assignedTo) {
        await dbService.updateTask(activeTask.id, {
          status: 'Assigned',
          assignedTo: firebaseUser.uid,
        });
      }
      await dbService.updateTask(activeTask.id, {
        status: 'In Progress',
        assignedTo: activeTask.assignedTo || firebaseUser.uid,
        draftData: draft,
      });
      await dbService.createAnnotation({
        id: makeId('ann'),
        taskId: activeTask.id,
        projectId: activeTask.projectId,
        recordId: activeTask.recordId,
        annotationType,
        authorId: firebaseUser.uid,
        authorName: profile?.displayName,
        version: history.length + 1,
        payload: draft,
        status: 'Draft',
        isShared: true,
      });
      setMessage({ type: 'success', text: 'Draft saved and versioned in database.' });
      await loadTasks();
    } catch (err) {
      setMessage({ type: 'error', text: formatErrorMessage(err, 'Failed to save draft.') });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!activeTask || !firebaseUser) return;
    setSaving(true);
    setMessage(null);
    try {
      if (activeTask.status === 'Pending' && !activeTask.assignedTo) {
        await dbService.updateTask(activeTask.id, {
          status: 'Assigned',
          assignedTo: firebaseUser.uid,
        });
      }
      const annId = makeId('ann');
      await dbService.createAnnotation({
        id: annId,
        taskId: activeTask.id,
        projectId: activeTask.projectId,
        recordId: activeTask.recordId,
        annotationType,
        authorId: firebaseUser.uid,
        authorName: profile?.displayName,
        version: history.length + 1,
        payload: draft,
        status: 'Submitted',
        isShared: true,
      });

      await dbService.updateTask(activeTask.id, {
        status: 'Submitted',
        assignedTo: activeTask.assignedTo || firebaseUser.uid,
        draftData: draft,
        submittedData: draft,
      });

      if (record) {
        const nextPayload = { ...record.payload, ...draft };
        await dbService.updateDatasetRecord(record.id, {
          domain: typeof draft.domain === 'string' && draft.domain ? draft.domain : record.domain,
          qualityStatus: typeof draft.qualityStatus === 'string' && draft.qualityStatus ? draft.qualityStatus : record.qualityStatus,
          payload: nextPayload,
        });
      }

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: profile?.role || 'Annotator',
        action: 'Submitted Annotation',
        entityType: 'task',
        entityId: activeTask.id,
        details: `${meta.label} (v${history.length + 1})`,
      });

      if (activeTask.reviewerId) {
        try {
          await dbService.createNotification({
            id: makeId('notif'),
            userId: activeTask.reviewerId,
            title: 'Annotation Ready for Review',
            message: `Task ${activeTask.id} (${meta.label}) was submitted by ${profile?.displayName || 'Annotator'}.`,
            category: 'review',
            read: false,
            linkPath: '/reviews',
          });
        } catch (notifErr) {
          console.warn('Reviewer notification skipped:', notifErr);
        }
      }

      setMessage({ type: 'success', text: `Task ${activeTask.id} submitted for Reviewer verification.` });
      await loadTasks();
    } catch (err) {
      setMessage({ type: 'error', text: formatErrorMessage(err, 'Submission failed.') });
    } finally {
      setSaving(false);
    }
  };

  const readOnly = activeTask ? ['Approved', 'Rejected'].includes(activeTask.status) : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">{meta.label}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{meta.summary}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tasks.some((t) => t.status === 'Pending') && (
            <button
              type="button"
              onClick={handlePullTask}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              <span>Pull Available Task</span>
            </button>
          )}
          <select
            value={activeTask?.id || ''}
            onChange={(e) => navigate(`${meta.route}/${e.target.value}`)}
            className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
          >
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} ({t.status}) — {t.sourceLanguage}
              </option>
            ))}
            {tasks.length === 0 && <option value="">No tasks found</option>}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center text-xs text-slate-500">
          Loading annotation workspace...
        </div>
      ) : !activeTask || !record ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No tasks currently exist for {meta.label}.
          </p>
          <p className="text-xs text-slate-500">
            Create a project using a {meta.datasetType} dataset and generate tasks in Project Management or Task Management.
          </p>
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold"
          >
            Go to Project Management
          </button>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-9 space-y-4">
            {/* Task Metadata Strip */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{activeTask.id}</span>
                <span>·</span>
                <span>{activeTask.sourceLanguage}{activeTask.targetLanguage ? ` → ${activeTask.targetLanguage}` : ''}</span>
                <span>·</span>
                <span>Record: <span className="font-mono">{record.id}</span></span>
                <span>·</span>
                <span>Revisions: <span className="font-mono tabular-nums">{activeTask.revisionCount}</span></span>
              </div>
              <StatusText status={activeTask.status} />
            </div>

            {activeTask.status === 'Revision Required' && Boolean(activeTask.reviewData?.comment) && (
              <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Reviewer Requested Revision: </span>
                  {String(activeTask.reviewData?.comment || '')}
                </div>
              </div>
            )}

            {/* Specific Editor */}
            {renderEditor({ task: activeTask, record, draft, setDraft, readOnly })}

            {message && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                  message.type === 'success'
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{message.text}</span>
              </div>
            )}

            {/* Save / Submit Actions */}
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={saving || readOnly}
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Draft</span>
              </button>
              <button
                type="button"
                disabled={saving || readOnly}
                onClick={handleSubmit}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit Annotation</span>
              </button>
            </div>
          </div>

          {/* Annotation History Sidebar */}
          <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 h-fit">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white pb-2 border-b border-slate-200 dark:border-slate-800">
              <History className="w-3.5 h-3.5" />
              <span>Annotation History ({history.length})</span>
            </div>
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold">v{item.version}</span>
                    <StatusText status={item.status} />
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    By {item.authorName || item.authorId}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...item.payload })}
                    className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Restore version into editor
                  </button>
                </div>
              ))}
              {history.length === 0 && (
                <p className="text-xs text-slate-500">No saved versions yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

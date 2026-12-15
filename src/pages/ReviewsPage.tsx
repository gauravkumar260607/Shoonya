import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { StatusText } from '../components/StatusText.tsx';
import { ANNOTATION_TYPE_META } from '../types/platform.ts';
import type { Task, DatasetRecord } from '../types/platform.ts';

export const ReviewsPage: React.FC = () => {
  const { firebaseUser, profile, effectiveRole } = useAuth();
  const [allQaTasks, setAllQaTasks] = useState<Task[]>([]);
  const [filterMode, setFilterMode] = useState<'Submitted' | 'All'>('Submitted');
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [record, setRecord] = useState<DatasetRecord | null>(null);
  const [comment, setComment] = useState('');
  const [finalRating, setFinalRating] = useState<number>(4);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canReview = ['Administrator', 'Reviewer', 'Superchecker'].includes(effectiveRole);

  const loadQueue = useCallback(async () => {
    try {
      const all = await dbService.listTasks();
      const qaTasks = all.filter((t) => t.status === 'Submitted' || t.status === 'Under Review');
      setAllQaTasks(qaTasks);
      const awaiting = qaTasks.filter((t) => t.status === 'Submitted');
      const visible = filterMode === 'Submitted' ? awaiting : qaTasks;
      const chosen = visible[0] || null;
      setSelectedTask(chosen);
      if (chosen) {
        const rec = await dbService.getDatasetRecord(chosen.recordId);
        setRecord(rec);
      } else {
        setRecord(null);
      }
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to load review queue.'));
    }
  }, [filterMode]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const queue =
    filterMode === 'Submitted'
      ? allQaTasks.filter((t) => t.status === 'Submitted')
      : allQaTasks;

  const selectItem = async (t: Task) => {
    setSelectedTask(t);
    setMsg(null);
    setErr(null);
    try {
      const rec = await dbService.getDatasetRecord(t.recordId);
      setRecord(rec);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to load task record.'));
    }
  };

  const handleDecision = async (decision: 'Approved' | 'Revision Required' | 'Rejected') => {
    if (!selectedTask || !firebaseUser) return;
    setErr(null);
    setMsg(null);
    try {
      const nextStatus =
        decision === 'Approved'
          ? 'Under Review' // Advances to Superchecker queue
          : decision === 'Revision Required'
          ? 'Revision Required'
          : 'Rejected';

      await dbService.createReview({
        id: makeId('rev'),
        taskId: selectedTask.id,
        projectId: selectedTask.projectId,
        reviewerId: firebaseUser.uid,
        reviewerName: profile?.displayName,
        decision,
        comment,
        finalRating,
        isShared: true,
      });

      await dbService.updateTask(selectedTask.id, {
        status: nextStatus,
        reviewerId: firebaseUser.uid,
        reviewData: {
          decision,
          comment,
          finalRating,
          reviewedBy: profile?.displayName || firebaseUser.uid,
          reviewedAt: new Date().toISOString(),
        },
        revisionCount:
          decision === 'Revision Required'
            ? selectedTask.revisionCount + 1
            : selectedTask.revisionCount,
      });

      if (selectedTask.assignedTo) {
        try {
          await dbService.createNotification({
            id: makeId('notif'),
            userId: selectedTask.assignedTo,
            title: `Review: ${decision}`,
            message: `Task ${selectedTask.id} marked ${decision} by Reviewer.`,
            category: 'review',
            read: false,
            linkPath: '/tasks',
          });
        } catch (notifErr) {
          console.warn('Annotator notification skipped:', notifErr);
        }
      }

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: `Reviewer ${decision}`,
        entityType: 'task',
        entityId: selectedTask.id,
        details: comment || decision,
      });

      setComment('');
      setMsg(
        decision === 'Approved'
          ? `Task ${selectedTask.id} approved by Reviewer and forwarded to Supercheck queue.`
          : `Task ${selectedTask.id} updated to ${nextStatus}.`
      );
      await loadQueue();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Review action failed.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold">Review Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Compare original records against annotator submissions, verify audio/translations, and route to Supercheck or Revision.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setFilterMode('Submitted')}
            className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              filterMode === 'Submitted'
                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white'
                : 'text-slate-500'
            }`}
          >
            Awaiting Review ({allQaTasks.filter((t) => t.status === 'Submitted').length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('All')}
            className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              filterMode === 'All'
                ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white'
                : 'text-slate-500'
            }`}
          >
            All Active QA ({allQaTasks.length})
          </button>
        </div>
      </div>

      {!canReview && (
        <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300">
          Your active role ({effectiveRole}) has read-only access to the Review Queue. Reviewer or Administrator role is required to submit decisions.
        </div>
      )}

      {msg && <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">{msg}</div>}
      {err && <div className="p-3 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">{err}</div>}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-2.5">
          {queue.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectItem(t)}
              className={`w-full text-left p-4 rounded-xl border transition-colors ${
                selectedTask?.id === t.id
                  ? 'border-blue-700 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold">{t.id}</span>
                <StatusText status={t.status} />
              </div>
              <div className="text-xs font-medium mt-1">
                {ANNOTATION_TYPE_META[t.annotationType]?.label || t.annotationType}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">{t.sourceLanguage}</div>
            </button>
          ))}
          {queue.length === 0 && (
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 text-center">
              Review queue is empty.
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {selectedTask && record ? (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold">
                    {ANNOTATION_TYPE_META[selectedTask.annotationType]?.label}
                  </h2>
                  <p className="text-xs text-slate-500 font-mono">
                    {selectedTask.id} · Record {record.id}
                  </p>
                </div>
                <StatusText status={selectedTask.status} />
              </div>

              <div className="grid md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-500">Original Dataset Payload</div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {JSON.stringify(record.payload, null, 2)}
                  </pre>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-500">Annotator Submission</div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-900 dark:text-white">
                    {JSON.stringify(selectedTask.submittedData || selectedTask.draftData || {}, null, 2)}
                  </pre>
                </div>
              </div>

              {typeof record.payload.audioUrl === 'string' && record.payload.audioUrl && (
                <audio controls src={record.payload.audioUrl} className="w-full" />
              )}

              <div className="grid sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Reviewer Feedback &amp; Comments</label>
                  <textarea
                    rows={2}
                    disabled={!canReview}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Document review rationale or requested corrections..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Verified Quality Score (0–4)</label>
                  <select
                    disabled={!canReview}
                    value={finalRating}
                    onChange={(e) => setFinalRating(Number(e.target.value))}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {[0, 1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n} / 4
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!canReview}
                  onClick={() => handleDecision('Rejected')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold disabled:opacity-40"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  disabled={!canReview}
                  onClick={() => handleDecision('Revision Required')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-semibold disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Request Revision</span>
                </button>
                <button
                  type="button"
                  disabled={!canReview}
                  onClick={() => handleDecision('Approved')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-40"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve &amp; Send to Supercheck</span>
                </button>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500 py-10 text-center">
              Select a submitted task from the Review Queue to inspect.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

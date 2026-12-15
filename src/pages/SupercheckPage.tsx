import React, { useEffect, useState, useCallback } from 'react';
import { Award, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { StatusText } from '../components/StatusText.tsx';
import { ANNOTATION_TYPE_META } from '../types/platform.ts';
import type { Task, DatasetRecord } from '../types/platform.ts';

export const SupercheckPage: React.FC = () => {
  const { firebaseUser, profile, effectiveRole } = useAuth();
  const [queue, setQueue] = useState<Task[]>([]);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [record, setRecord] = useState<DatasetRecord | null>(null);
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canSupercheck = ['Administrator', 'Superchecker'].includes(effectiveRole);

  const loadQueue = useCallback(async () => {
    try {
      const all = await dbService.listTasks();
      const ready = all.filter((t) => t.status === 'Under Review');
      setQueue(ready);
      const chosen = ready[0] || null;
      setSelectedTask(chosen);
      if (chosen) {
        setRecord(await dbService.getDatasetRecord(chosen.recordId));
      } else {
        setRecord(null);
      }
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to load supercheck queue.'));
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleFinalDecision = async (decision: 'Approved' | 'Rejected') => {
    if (!selectedTask || !firebaseUser) return;
    setErr(null);
    setMsg(null);
    try {
      await dbService.createSupercheck({
        id: makeId('sup'),
        taskId: selectedTask.id,
        projectId: selectedTask.projectId,
        supercheckerId: firebaseUser.uid,
        supercheckerName: profile?.displayName,
        decision,
        comment,
        isShared: true,
      });

      await dbService.updateTask(selectedTask.id, {
        status: decision,
        supercheckerId: firebaseUser.uid,
        supercheckData: {
          decision,
          comment,
          verifiedBy: profile?.displayName || firebaseUser.uid,
          verifiedAt: new Date().toISOString(),
        },
      });

      if (record && decision === 'Approved') {
        await dbService.updateDatasetRecord(record.id, {
          qualityStatus: 'Clean',
          payload: { ...record.payload, ...(selectedTask.submittedData || {}), superchecked: true },
        });
      }

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: `Supercheck ${decision}`,
        entityType: 'task',
        entityId: selectedTask.id,
        details: comment || decision,
      });

      setComment('');
      setMsg(
        decision === 'Approved'
          ? `Task ${selectedTask.id} finalized into Approved Corpus.`
          : `Task ${selectedTask.id} rejected at Supercheck.`
      );
      await loadQueue();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Supercheck failed.'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Supercheck Final Verification</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Perform final institutional quality checks on reviewer-approved annotations before promoting records to the final approved corpus.
        </p>
      </div>

      {!canSupercheck && (
        <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300">
          Your active role ({effectiveRole}) cannot perform Supercheck approvals. Switch to Superchecker or Administrator.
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
              onClick={async () => {
                setErr(null);
                setSelectedTask(t);
                try {
                  setRecord(await dbService.getDatasetRecord(t.recordId));
                } catch (e) {
                  setRecord(null);
                  setErr(formatErrorMessage(e, 'Failed to load task record.'));
                }
              }}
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
              No tasks awaiting Supercheck verification.
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          {selectedTask && record ? (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold">{selectedTask.id} — Final Verification</h2>
                  <p className="text-xs text-slate-500">
                    {ANNOTATION_TYPE_META[selectedTask.annotationType]?.label}
                  </p>
                </div>
                <StatusText status={selectedTask.status} />
              </div>

              <div className="grid md:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-500 mb-1">Original</div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px]">{JSON.stringify(record.payload, null, 2)}</pre>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-500 mb-1">Annotation</div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px]">{JSON.stringify(selectedTask.submittedData || {}, null, 2)}</pre>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-500 mb-1">Reviewer Decision</div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px]">{JSON.stringify(selectedTask.reviewData || {}, null, 2)}</pre>
                </div>
              </div>

              <textarea
                rows={2}
                disabled={!canSupercheck}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Final Superchecker audit remarks..."
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!canSupercheck}
                  onClick={() => handleFinalDecision('Rejected')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold disabled:opacity-40"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject Record</span>
                </button>
                <button
                  type="button"
                  disabled={!canSupercheck}
                  onClick={() => handleFinalDecision('Approved')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Final Approve Corpus</span>
                </button>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500 py-10 text-center">
              Select a reviewer-approved item on the left to complete final verification.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

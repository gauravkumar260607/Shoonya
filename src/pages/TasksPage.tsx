import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, UserPlus, UserMinus, DownloadCloud, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { StatusText } from '../components/StatusText.tsx';
import { ANNOTATION_TYPE_META } from '../types/platform.ts';
import type { Task, TaskStatus, UserDirectoryEntry } from '../types/platform.ts';

const ALL_STATUSES: TaskStatus[] = [
  'Pending',
  'Assigned',
  'In Progress',
  'Submitted',
  'Under Review',
  'Revision Required',
  'Approved',
  'Rejected',
];

export const TasksPage: React.FC = () => {
  const { firebaseUser, effectiveRole, projects } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserDirectoryEntry[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [projectFilter, setProjectFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [t, u] = await Promise.all([dbService.listTasks(), dbService.listUserDirectory()]);
      setTasks(t);
      setUsers(u);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to load tasks.'));
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isAdmin = effectiveRole === 'Administrator';

  const handlePullPending = async () => {
    if (!firebaseUser) return;
    setErr(null);
    setMsg(null);
    const pending = tasks.find((t) => t.status === 'Pending');
    if (!pending) {
      setMsg('No Pending tasks available in the pool.');
      return;
    }
    try {
      await dbService.updateTask(pending.id, { status: 'Assigned', assignedTo: firebaseUser.uid });
      setMsg(`Pulled task ${pending.id} into your queue.`);
      await loadAll();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to pull pending task.'));
    }
  };

  const handleReassign = async (taskId: string, uid: string) => {
    setErr(null);
    setMsg(null);
    try {
      await dbService.updateTask(taskId, {
        assignedTo: uid || '',
        status: uid ? 'Assigned' : 'Pending',
      });
      setMsg(uid ? `Assigned ${taskId}.` : `Deallocated ${taskId} back to Pending pool.`);
      await loadAll();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to reassign task.'));
    }
  };

  const filtered = tasks.filter((t) => {
    if (statusFilter !== 'All' && t.status !== statusFilter) return false;
    if (projectFilter !== 'All' && t.projectId !== projectFilter) return false;
    if (
      search.trim() &&
      !`${t.id} ${t.sourceLanguage} ${t.annotationType}`.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Task Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track task lifecycles, pull pending tasks, reassign workloads, and resume incomplete annotations.
          </p>
        </div>
        <button
          type="button"
          onClick={handlePullPending}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
        >
          <DownloadCloud className="w-3.5 h-3.5" />
          <span>Pull Available Task</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search task ID or language..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <option value="All">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <option value="All">All Statuses</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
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

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="py-3 px-4 font-semibold">Task ID</th>
              <th className="py-3 px-4 font-semibold">Annotation Type</th>
              <th className="py-3 px-4 font-semibold">Languages</th>
              <th className="py-3 px-4 font-semibold">Assignee</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((t) => {
              const meta = ANNOTATION_TYPE_META[t.annotationType];
              const assignee = users.find((u) => u.uid === t.assignedTo);
              return (
                <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono font-semibold">{t.id}</td>
                  <td className="py-3 px-4">{meta?.label || t.annotationType}</td>
                  <td className="py-3 px-4">
                    {t.sourceLanguage}{t.targetLanguage ? ` → ${t.targetLanguage}` : ''}
                  </td>
                  <td className="py-3 px-4">
                    {isAdmin ? (
                      <select
                        value={t.assignedTo || ''}
                        onChange={(e) => handleReassign(t.id, e.target.value)}
                        className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="">Unassigned</option>
                        {users.map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.displayName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span>{assignee?.displayName || 'Unassigned'}</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={t.status} />
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {isAdmin && t.assignedTo && (
                      <button
                        type="button"
                        title="Deallocate"
                        onClick={() => handleReassign(t.id, '')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                      >
                        <UserMinus className="w-3 h-3" />
                        <span>Deallocate</span>
                      </button>
                    )}
                    {!t.assignedTo && firebaseUser && (
                      <button
                        type="button"
                        onClick={() => handleReassign(t.id, firebaseUser.uid)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>Claim</span>
                      </button>
                    )}
                    <Link
                      to={`${meta?.route || '/annotate/sentence-verification'}/${t.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-700 text-white text-[11px] font-semibold"
                    >
                      <span>{['In Progress', 'Revision Required'].includes(t.status) ? 'Resume' : 'Open'}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  No tasks match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

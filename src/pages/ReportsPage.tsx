import React, { useEffect, useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Download, FileSpreadsheet, Filter } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { ANNOTATION_TYPE_META } from '../types/platform.ts';
import type {
  Dataset,
  DatasetRecord,
  Task,
  AnnotationEntry,
  UserDirectoryEntry,
} from '../types/platform.ts';

function toTimestampMs(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    return (val as { seconds: number }).seconds * 1000;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const t = new Date(val).getTime();
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

function escapeCsv(v: unknown): string {
  const str = v === undefined || v === null ? '' : String(v);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const ReportsPage: React.FC = () => {
  const { projects, languages } = useAuth();

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [records, setRecords] = useState<DatasetRecord[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [annotations, setAnnotations] = useState<AnnotationEntry[]>([]);
  const [users, setUsers] = useState<UserDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [projectId, setProjectId] = useState('All');
  const [datasetId, setDatasetId] = useState('All');
  const [language, setLanguage] = useState('All');
  const [userId, setUserId] = useState('All');
  const [annotationType, setAnnotationType] = useState('All');
  const [status, setStatus] = useState('All');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [d, r, t, a, u] = await Promise.all([
          dbService.listDatasets(),
          dbService.listDatasetRecords(),
          dbService.listTasks(),
          dbService.listAnnotations(),
          dbService.listUserDirectory(),
        ]);
        if (!active) return;
        setDatasets(d);
        setRecords(r);
        setTasks(t);
        setAnnotations(a);
        setUsers(u);
      } catch (e) {
        if (active) setErr(formatErrorMessage(e, 'Failed to load analytics reports.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredTasks = useMemo(() => {
    const fromMs = dateFrom ? new Date(dateFrom).getTime() : null;
    const toMs = dateTo ? new Date(dateTo).getTime() + 86400000 - 1 : null;

    return tasks.filter((t) => {
      if (projectId !== 'All' && t.projectId !== projectId) return false;
      if (datasetId !== 'All' && t.datasetId !== datasetId) return false;
      if (language !== 'All' && t.sourceLanguage !== language && t.targetLanguage !== language) {
        return false;
      }
      if (
        userId !== 'All' &&
        t.assignedTo !== userId &&
        t.reviewerId !== userId &&
        t.supercheckerId !== userId
      ) {
        return false;
      }
      if (annotationType !== 'All' && t.annotationType !== annotationType) return false;
      if (status !== 'All' && t.status !== status) return false;

      if (fromMs || toMs) {
        const ms = toTimestampMs(t.updatedAt || t.createdAt);
        if (ms !== null) {
          if (fromMs && ms < fromMs) return false;
          if (toMs && ms > toMs) return false;
        }
      }
      return true;
    });
  }, [tasks, projectId, datasetId, language, userId, annotationType, status, dateFrom, dateTo]);

  const filteredAnnotations = useMemo(() => {
    const taskIds = new Set(filteredTasks.map((t) => t.id));
    return annotations.filter((a) => taskIds.has(a.taskId));
  }, [annotations, filteredTasks]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (datasetId !== 'All' && r.datasetId !== datasetId) return false;
      if (language !== 'All' && r.language !== language && r.targetLanguage !== language) return false;
      return true;
    });
  }, [records, datasetId, language]);

  const kpis = [
    { label: 'Total Projects', value: projects.length },
    { label: 'Datasets', value: datasets.length },
    { label: 'Filtered Records', value: filteredRecords.length },
    { label: 'Annotations', value: filteredAnnotations.length },
    {
      label: 'Pending / Active',
      value: filteredTasks.filter((t) =>
        ['Pending', 'Assigned', 'In Progress', 'Revision Required'].includes(t.status)
      ).length,
    },
    {
      label: 'Submitted / Review',
      value: filteredTasks.filter((t) => ['Submitted', 'Under Review'].includes(t.status)).length,
    },
    { label: 'Rejected', value: filteredTasks.filter((t) => t.status === 'Rejected').length },
    { label: 'Approved', value: filteredTasks.filter((t) => t.status === 'Approved').length },
  ];

  const byLanguage = useMemo(() => {
    return languages
      .map((l) => ({
        language: l.englishName,
        tasks: filteredTasks.filter((t) => t.sourceLanguage === l.englishName).length,
        approved: filteredTasks.filter(
          (t) => t.sourceLanguage === l.englishName && t.status === 'Approved'
        ).length,
      }))
      .filter((x) => x.tasks > 0);
  }, [languages, filteredTasks]);

  const byProject = useMemo(() => {
    return projects.map((p) => {
      const pTasks = filteredTasks.filter((t) => t.projectId === p.id);
      return {
        name: p.title.length > 22 ? `${p.title.slice(0, 22)}...` : p.title,
        total: pTasks.length,
        approved: pTasks.filter((t) => t.status === 'Approved').length,
      };
    });
  }, [projects, filteredTasks]);

  const byUser = useMemo(() => {
    return users
      .map((u) => ({
        user: u.displayName,
        assigned: filteredTasks.filter((t) => t.assignedTo === u.uid).length,
        completed: filteredTasks.filter(
          (t) => t.assignedTo === u.uid && ['Submitted', 'Under Review', 'Approved'].includes(t.status)
        ).length,
      }))
      .filter((u) => u.assigned > 0 || u.completed > 0);
  }, [users, filteredTasks]);

  const qualityCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of filteredRecords) {
      const q = r.qualityStatus || 'Unchecked';
      map[q] = (map[q] || 0) + 1;
    }
    return Object.entries(map).map(([statusLabel, count]) => ({ status: statusLabel, count }));
  }, [filteredRecords]);

  const exportCsv = (excelCompatible: boolean) => {
    const headers = [
      'Task ID',
      'Project',
      'Dataset ID',
      'Record ID',
      'Annotation Type',
      'Source Language',
      'Target Language',
      'Status',
      'Revision Count',
      'Annotator',
      'Payload Summary',
    ];
    const rows = filteredTasks.map((t) => {
      const proj = projects.find((p) => p.id === t.projectId)?.title || t.projectId;
      const annotator = users.find((u) => u.uid === t.assignedTo)?.displayName || t.assignedTo || '';
      const summary = JSON.stringify(t.submittedData || t.draftData || {});
      return [
        t.id,
        proj,
        t.datasetId,
        t.recordId,
        t.annotationType,
        t.sourceLanguage,
        t.targetLanguage || '',
        t.status,
        t.revisionCount,
        annotator,
        summary,
      ]
        .map(escapeCsv)
        .join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const bom = excelCompatible ? '\uFEFF' : '';
    const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = excelCompatible ? 'adivaani_shoonya_report_excel.csv' : 'adivaani_shoonya_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Reports &amp; Analytics</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track annotation throughput, language coverage, quality distributions, and export filtered CSV/Excel reports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportCsv(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportCsv(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel (UTF-8)</span>
          </button>
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {/* Multi-axis Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Filter className="w-3.5 h-3.5" />
            <span>Report Filters</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setDateFrom('');
              setDateTo('');
              setProjectId('All');
              setDatasetId('All');
              setLanguage('All');
              setUserId('All');
              setAnnotationType('All');
              setStatus('All');
            }}
            className="text-xs text-blue-700 dark:text-blue-400 hover:underline"
          >
            Reset Filters
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <input
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">Project: All</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <select
            value={datasetId}
            onChange={(e) => setDatasetId(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">Dataset: All</option>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">Language: All</option>
            {languages.map((l) => (
              <option key={l.id} value={l.englishName}>
                {l.englishName}
              </option>
            ))}
          </select>
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">User: All</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName}
              </option>
            ))}
          </select>
          <select
            value={annotationType}
            onChange={(e) => setAnnotationType(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">Annotation Type: All</option>
            {Object.entries(ANNOTATION_TYPE_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">Status: All</option>
            {[
              'Pending',
              'Assigned',
              'In Progress',
              'Submitted',
              'Under Review',
              'Revision Required',
              'Approved',
              'Rejected',
            ].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5"
          >
            <div className="text-[11px] text-slate-500">{k.label}</div>
            <div className="text-xl font-display font-bold font-mono tabular-nums mt-1">
              {loading ? '—' : k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Language Throughput</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byLanguage}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="language" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="tasks" name="Total Tasks" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="approved" name="Approved" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Project Progress</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byProject}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="total" name="Tasks" fill="#334155" radius={[4, 4, 0, 0]} />
                <Bar dataKey="approved" name="Approved" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Annotator &amp; User Productivity</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byUser}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="user" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="assigned" name="Assigned" fill="#64748b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completed" name="Submitted/Approved" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Corpus Quality Classification</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={qualityCounts}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Records" fill="#0284c7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

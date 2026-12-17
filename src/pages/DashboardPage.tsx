import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  ArrowRight,
  Languages,
  ScanText,
  Mic,
  AudioWaveform,
  Volume2,
  Film,
  CheckSquare,
  FolderKanban,
  Database,
  ClipboardList,
  RefreshCw,
  BookA,
  Bot,
  GraduationCap,
  Compass,
  Archive,
  Image,
  Bookmark,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { seedPlatformIfEmpty } from '../lib/seedData.ts';
import { StatusText } from '../components/StatusText.tsx';
import { ANNOTATION_TYPE_META } from '../types/platform.ts';
import type {
  DatasetRecord,
  Task,
  ProcessingJob,
  AuditLog,
} from '../types/platform.ts';

export const DashboardPage: React.FC = () => {
  const { firebaseUser, profile, projects, languages, effectiveRole, refreshSharedData } = useAuth();
  const [records, setRecords] = useState<DatasetRecord[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingDemo, setSyncingDemo] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [dashError, setDashError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setDashError(null);
    try {
      const [, recs, tks, pJobs, logs] = await Promise.all([
        dbService.listDatasets(),
        dbService.listDatasetRecords(),
        dbService.listTasks(),
        firebaseUser ? dbService.listProcessingJobs(firebaseUser.uid) : Promise.resolve([]),
        firebaseUser
          ? dbService.listAuditLogs(
              firebaseUser.email?.toLowerCase() === 'gauravkumar260607@gmail.com'
                ? undefined
                : firebaseUser.uid
            )
          : Promise.resolve([]),
      ]);
      setRecords(recs);
      setTasks(tks);
      setJobs(pJobs);
      setAudits(logs);
    } catch (err) {
      setDashError(formatErrorMessage(err, 'Failed to load dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, effectiveRole]);

  const handleSyncDemoData = async () => {
    if (!firebaseUser) return;
    setSyncingDemo(true);
    setSyncMessage(null);
    setDashError(null);
    try {
      await seedPlatformIfEmpty(firebaseUser.uid, profile?.displayName || 'Admin', true);
      await refreshSharedData();
      await loadDashboard();
      setSyncMessage('Demo corpus verified & synced across all 10 annotation modules and 11 languages.');
    } catch (err) {
      setDashError(formatErrorMessage(err, 'Failed to sync demo corpus.'));
    } finally {
      setSyncingDemo(false);
    }
  };

  const pendingTasks = tasks.filter((t) =>
    ['Pending', 'Assigned', 'In Progress', 'Revision Required'].includes(t.status)
  );
  const submittedTasks = tasks.filter((t) => t.status === 'Submitted');
  const underReviewTasks = tasks.filter((t) => t.status === 'Under Review');
  const approvedTasks = tasks.filter((t) => t.status === 'Approved');

  const languageStats = languages
    .map((l) => ({
      language: l.englishName,
      records: records.filter((r) => r.language === l.englishName).length,
      tasks: tasks.filter((t) => t.sourceLanguage === l.englishName).length,
    }))
    .filter((x) => x.records > 0 || x.tasks > 0)
    .slice(0, 8);

  const adivaaniTools = [
    { label: 'Text Translation', desc: 'Translate & transliterate tribal language text', to: '/tools/text-to-text', icon: Languages },
    { label: 'OCR Extraction', desc: 'Read printed, handwritten & PDF scripts', to: '/tools/ocr', icon: ScanText },
    { label: 'Speech-to-Text', desc: 'Transcribe field audio & translate text', to: '/tools/speech-to-text', icon: Mic },
    { label: 'Speech-to-Speech', desc: 'Spoken translation with WAV output', to: '/tools/speech-to-speech', icon: AudioWaveform },
    { label: 'Text-to-Speech', desc: 'Synthesize speech across supported voices', to: '/tools/text-to-speech', icon: Volume2 },
    { label: 'Video Subtitles', desc: 'Extract speech & export SRT/VTT captions', to: '/tools/video-subtitle', icon: Film },
    { label: 'Dictionary', desc: 'Search tribal words, meanings & translations', to: '/tools/dictionary', icon: BookA },
    { label: 'Jago AI Assistant', desc: 'Multilingual conversational assistant & history', to: '/tools/jago-assistant', icon: Bot },
  ];

  const communityModules = [
    { label: 'Learn Languages', desc: 'Script primers, flashcards & audio drills', to: '/learn', icon: GraduationCap },
    { label: 'Explore Languages', desc: 'Browse tribal dialects & capability matrix', to: '/explore', icon: Compass },
    { label: 'Preserve Archive', desc: 'Folklore, songs, proverbs & audio records', to: '/preserve', icon: Archive },
    { label: 'Media Gallery', desc: 'Inspect & manage uploaded images, audio & PDFs', to: '/gallery', icon: Image },
    { label: 'Saved Phrases', desc: 'Personal phrasebook with TTS & CSV export', to: '/saved-phrases', icon: Bookmark },
  ];

  const shoonyaModules = Object.entries(ANNOTATION_TYPE_META).map(([key, meta]) => ({
    key,
    ...meta,
    openCount: tasks.filter((t) => t.annotationType === key).length,
  }));

  const isAdmin = profile?.role === 'Administrator';

  return (
    <div className="space-y-8">
      {/* Executive Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Executive Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Tribal language processing, corpus curation, and 3-stage quality verification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <button
              type="button"
              disabled={syncingDemo}
              onClick={handleSyncDemoData}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingDemo ? 'animate-spin' : ''}`} />
              <span>{syncingDemo ? 'Syncing Demo Data...' : 'Sync Demo Data'}</span>
            </button>
          )}
          <Link
            to="/projects"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Projects</span>
          </Link>
          <Link
            to="/tasks"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Open Task Queue</span>
          </Link>
        </div>
      </div>

      {syncMessage && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-300">
          {syncMessage}
        </div>
      )}
      {dashError && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {dashError}
        </div>
      )}

      {/* 4 Focused KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Active Projects', value: projects.length, sub: `${languages.filter((l) => l.active).length} languages` },
          { label: 'Corpus Records', value: records.length, sub: `${jobs.length} AI studio runs` },
          { label: 'Awaiting QA', value: pendingTasks.length + submittedTasks.length + underReviewTasks.length, sub: `${submittedTasks.length} in review` },
          { label: 'Approved Corpus', value: approvedTasks.length, sub: 'Superchecked & verified' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className="text-3xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {loading ? '—' : kpi.value}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Simple 4-Step QA Workflow Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Annotation &amp; Quality Pipeline
          </h2>
          <Link to="/reports" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline">
            Export Reports →
          </Link>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { step: '1. Annotate', count: pendingTasks.length, desc: 'Pending & assigned work', to: '/tasks' },
            { step: '2. Review', count: submittedTasks.length, desc: 'Submitted for verification', to: '/reviews' },
            { step: '3. Supercheck', count: underReviewTasks.length, desc: 'Final quality sign-off', to: '/supercheck' },
            { step: '4. Approved', count: approvedTasks.length, desc: 'Ready for corpus export', to: '/reports' },
          ].map((stage) => (
            <Link
              key={stage.step}
              to={stage.to}
              className="flex items-center justify-between p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-600/60 transition-colors"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{stage.step}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{stage.desc}</div>
              </div>
              <span className="text-lg font-display font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                {loading ? '—' : stage.count}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Adivaani Language Tools */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Language Processing Studio
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            1-click sample loaders enabled inside every tool
          </span>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {adivaaniTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.to}
                to={tool.to}
                className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-blue-600/60 transition-colors flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Icon className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>{tool.label}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{tool.desc}</p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700 shrink-0 mt-0.5 transition-colors" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Community, Learning & Preservation */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Community &amp; Preservation
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Learning primers, oral folklore archive &amp; personal phrasebook
          </span>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3">
          {communityModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.to}
                to={mod.to}
                className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 hover:border-blue-600/60 transition-colors flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <Icon className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span>{mod.label}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{mod.desc}</p>
                </div>
                <div className="flex items-center justify-end text-[11px] font-medium text-blue-700 dark:text-blue-400">
                  <span>Open →</span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Shoonya 10 Annotation Modules */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Annotation Workbenches (10 Modules)
          </h2>
          <Link to="/datasets" className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1">
            <Database className="w-3.5 h-3.5" />
            <span>Browse Datasets</span>
          </Link>
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3">
          {shoonyaModules.map((mod) => (
            <Link
              key={mod.key}
              to={mod.route}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 hover:border-blue-600/60 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <CheckSquare className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="line-clamp-1">{mod.label}</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                  {mod.summary}
                </p>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>{mod.datasetType}</span>
                <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                  {mod.openCount} {mod.openCount === 1 ? 'task' : 'tasks'}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Bottom Row: Language Coverage Chart + Active Queues */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Corpus Volume by Language
            </h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">{records.length} records</span>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={languageStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="language" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="records" name="Records" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="tasks" name="Tasks" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Priority Tasks &amp; Recent Activity
            </h3>
            <Link to="/tasks" className="text-xs text-blue-700 dark:text-blue-400 hover:underline">
              All Tasks
            </Link>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingTasks.slice(0, 4).map((t) => {
              const meta = ANNOTATION_TYPE_META[t.annotationType];
              return (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`${meta?.route || '/annotate/sentence-verification'}/${t.id}`}
                      className="text-xs font-semibold text-slate-900 dark:text-white hover:text-blue-700 truncate block"
                    >
                      {meta?.label || t.annotationType}
                    </Link>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                      <span className="font-mono">{t.id}</span>
                      <span>·</span>
                      <span>{t.sourceLanguage}{t.targetLanguage ? ` → ${t.targetLanguage}` : ''}</span>
                    </div>
                  </div>
                  <StatusText status={t.status} />
                </div>
              );
            })}
            {pendingTasks.length === 0 && (
              <p className="text-xs text-slate-500 py-4">No pending tasks in queue.</p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-slate-500">Latest Activity</div>
            <div className="space-y-1.5">
              {audits.slice(0, 3).map((a) => (
                <div key={a.id} className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="truncate">
                    <span className="font-semibold">{a.actorName || a.actorRole}</span> · {a.action}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">{a.entityId}</span>
                </div>
              ))}
              {audits.length === 0 && jobs.slice(0, 3).map((j) => (
                <div key={j.id} className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="truncate">{j.toolType}: {j.sourceLanguage}</span>
                  <StatusText status={j.status} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

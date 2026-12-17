import React, { useState, useEffect } from 'react';
import {
  Languages,
  ShieldCheck,
  AudioLines,
  FileText,
  ArrowRight,
  ExternalLink,
  LogOut,
  Copy,
  Check,
  RefreshCw,
  Download,
  Code2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { supabaseProjectRef } from '../lib/supabase.ts';

export const LoginPage: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    retryAuthInit,
    logout,
    firebaseUser,
    authError,
    supabaseSchemaMissing,
    oauthRedirectUrl,
    isSupabaseMode,
  } = useAuth();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [setupSql, setSetupSql] = useState<string>('');
  const [loadingSql, setLoadingSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlPreview, setShowSqlPreview] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [resolvedProjectRef, setResolvedProjectRef] = useState<string | null>(supabaseProjectRef);

  useEffect(() => {
    if (!supabaseSchemaMissing || setupSql) return;
    let active = true;
    setLoadingSql(true);
    fetch('/api/supabase/setup-sql')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load SQL'))))
      .then((data: { sql: string; projectRef?: string | null }) => {
        if (!active) return;
        setSetupSql(data.sql || '');
        if (data.projectRef) setResolvedProjectRef(data.projectRef);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingSql(false);
      });
    return () => {
      active = false;
    };
  }, [supabaseSchemaMissing, setupSql]);

  const copyViaFallback = (text: string): boolean => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopySetupSql = async () => {
    let sqlText = setupSql;
    if (!sqlText) {
      setLoadingSql(true);
      try {
        const res = await fetch('/api/supabase/setup-sql');
        if (res.ok) {
          const data = (await res.json()) as { sql: string; projectRef?: string | null };
          sqlText = data.sql || '';
          setSetupSql(sqlText);
          if (data.projectRef) setResolvedProjectRef(data.projectRef);
        }
      } finally {
        setLoadingSql(false);
      }
    }
    if (!sqlText) return;

    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(sqlText);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      ok = copyViaFallback(sqlText);
    }
    if (ok) {
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 3000);
    } else {
      setShowSqlPreview(true);
    }
  };

  const handleDownloadSql = () => {
    if (!setupSql) return;
    const blob = new Blob([setupSql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'adivaani_supabase_setup.sql';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRetryInit = async () => {
    setRetrying(true);
    try {
      await retryAuthInit();
    } finally {
      setRetrying(false);
    }
  };

  const sqlEditorUrl = resolvedProjectRef
    ? `https://supabase.com/dashboard/project/${resolvedProjectRef}/sql/new`
    : 'https://supabase.com/dashboard';

  const handleGoogleSignIn = async () => {
    if (googlePending) return;
    setGooglePending(true);
    try {
      await signInWithGoogle();
    } finally {
      setGooglePending(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(email.trim(), password, displayName.trim() || email.split('@')[0]);
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 grid lg:grid-cols-12">
      {/* Left Column: Editorial Context & Visual */}
      <div className="lg:col-span-7 flex flex-col justify-between p-8 lg:p-12 bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold text-lg">
              AS
            </div>
            <span className="font-display font-semibold text-lg tracking-tight">
              Adivaani Shoonya
            </span>
          </div>

          <div className="space-y-3 max-w-2xl">
            <h1 className="text-3xl lg:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              Indian Tribal Language Processing &amp; Corpus Annotation Workbench
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              A unified linguistic infrastructure combining Adivaani speech, OCR, translation, and
              video subtitling tools with Shoonya-grade dataset curation, multi-stage annotation,
              peer review, and supercheck verification.
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 aspect-video max-h-[340px]">
            <img
              src="/src/assets/images/login_heritage_banner_1795231246682.jpg"
              alt="Archival Indian tribal linguistic manuscripts and research workspace"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-6 pt-8 mt-8 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Languages className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>11+ Languages</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Gondi, Santali, Mundari, Bhili, Kokborok, Garo, Koya, Kui, Bettakuruba, Hindi &amp; English.
            </p>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <AudioLines className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>8 Language Studios</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Text-to-Text, OCR, Speech-to-Text, Speech-to-Speech, TTS, Video Subtitles, Dictionary &amp; Jago AI.
            </p>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>3-Stage QA Pipeline</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Annotator, Reviewer, and Superchecker verification across 10 annotation workflows.
            </p>
          </div>
        </div>
      </div>

      {/* Right Column: Authentication */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 lg:p-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Sign in to Workspace
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Authenticate with your institutional or verified account to access language
              tools, annotation queues, and corpus datasets.
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 space-y-2.5">
              <p>{authError}</p>
              {supabaseSchemaMissing && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySetupSql}
                      disabled={loadingSql}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white font-semibold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSql ? 'Copied SQL!' : loadingSql ? 'Loading SQL...' : 'Copy Setup SQL'}</span>
                    </button>
                    {setupSql && (
                      <button
                        type="button"
                        onClick={handleDownloadSql}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-800 dark:text-red-200 font-semibold hover:bg-red-100/60 dark:hover:bg-red-900/40 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download .sql</span>
                      </button>
                    )}
                    <a
                      href={sqlEditorUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-800 dark:text-red-200 font-semibold hover:bg-red-100/60 dark:hover:bg-red-900/40 transition-colors"
                    >
                      <span>Open Supabase SQL Editor</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={handleRetryInit}
                      disabled={retrying}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-800 dark:text-red-200 font-semibold hover:bg-red-100/60 dark:hover:bg-red-900/40 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
                      <span>{retrying ? 'Checking...' : 'Retry Sign-In'}</span>
                    </button>
                    {setupSql && (
                      <button
                        type="button"
                        onClick={() => setShowSqlPreview((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium underline cursor-pointer"
                      >
                        <Code2 className="w-3 h-3" />
                        <span>{showSqlPreview ? 'Hide SQL' : 'View SQL'}</span>
                      </button>
                    )}
                  </div>
                  {showSqlPreview && setupSql && (
                    <textarea
                      readOnly
                      value={setupSql}
                      onFocus={(e) => e.currentTarget.select()}
                      rows={6}
                      aria-label="Supabase setup SQL"
                      className="w-full p-2 rounded border border-red-200 dark:border-red-800 bg-white dark:bg-slate-950 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                    />
                  )}
                  <p className="text-[11px] text-red-700/90 dark:text-red-300/90">
                    Or click <strong>Continue with Google</strong> below to sign in right away using Cloud Firestore.
                  </p>
                </div>
              )}
              {firebaseUser && (
                <div>
                  <button
                    type="button"
                    onClick={logout}
                    className="inline-flex items-center gap-1.5 font-semibold text-red-800 dark:text-red-200 underline hover:no-underline cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out ({firebaseUser.email || 'current account'})</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {oauthRedirectUrl && (
            <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-xs text-blue-900 dark:text-blue-200 space-y-2">
              <p>
                Google sign-in must open outside the embedded preview window. Open it in a new
                tab to finish authenticating:
              </p>
              <a
                href={oauthRedirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold transition-colors"
              >
                <span>Open Google Sign-In in New Tab</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googlePending}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <span>{googlePending ? 'Connecting to Google...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {isSupabaseMode && (
            <form onSubmit={handleEmailSubmit} className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {authMode === 'signin' ? 'Email & Password Sign-In' : 'Create Account'}
                </span>
                <button
                  type="button"
                  onClick={() => setAuthMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
                  className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                >
                  {authMode === 'signin' ? 'Register instead' : 'Back to sign in'}
                </button>
              </div>
              {authMode === 'signup' && (
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              )}
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {submitting
                  ? 'Please wait...'
                  : authMode === 'signin'
                    ? 'Sign in with Email'
                    : 'Register Account'}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-start gap-2">
              <FileText className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
              <span>
                New accounts register as Annotators by default. Administrators can assign Reviewer,
                Superchecker, and Administrator roles in User Management.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

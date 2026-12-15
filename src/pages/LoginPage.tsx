import React, { useState } from 'react';
import { Languages, ShieldCheck, AudioLines, FileText, ArrowRight, ExternalLink, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const LoginPage: React.FC = () => {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    logout,
    firebaseUser,
    authError,
    oauthRedirectUrl,
    isSupabaseMode,
  } = useAuth();
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);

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
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 space-y-2">
              <p>{authError}</p>
              {firebaseUser && (
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1.5 font-semibold text-red-800 dark:text-red-200 underline hover:no-underline cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out ({firebaseUser.email || 'current account'})</span>
                </button>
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

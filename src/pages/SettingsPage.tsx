import React, { useEffect, useState } from 'react';
import { Settings as SettingsIcon, Plus, X, BookOpen, History, Save, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { dbService } from '../services/dbService.ts';
import { apiClient } from '../services/apiClient.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import type { AuditLog } from '../types/platform.ts';

export const SettingsPage: React.FC = () => {
  const {
    firebaseUser,
    profile,
    effectiveRole,
    languages,
    settings,
    selectedLanguage,
    setSelectedLanguage,
    refreshSharedData,
  } = useAuth();
  const { showToast } = useToast();
  const isAdmin = effectiveRole === 'Administrator';
  const isBootstrapAdmin =
    firebaseUser?.email?.toLowerCase() === 'gauravkumar260607@gmail.com';

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile?.preferredLanguage || selectedLanguage || 'Gondi'
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [ocrMaxSizeMb, setOcrMaxSizeMb] = useState(settings.ocrMaxSizeMb);
  const [videoMaxSizeMb, setVideoMaxSizeMb] = useState(settings.videoMaxSizeMb);
  const [maxTranslationChars, setMaxTranslationChars] = useState(settings.maxTranslationChars);
  const [domainOptions, setDomainOptions] = useState<string[]>(settings.domainOptions);
  const [newDomain, setNewDomain] = useState('');

  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [apiDocs, setApiDocs] = useState<{
    platform: string;
    version: string;
    auth: string;
    endpoints: Array<{ method: string; path: string; auth: boolean; description: string }>;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setOcrMaxSizeMb(settings.ocrMaxSizeMb);
    setVideoMaxSizeMb(settings.videoMaxSizeMb);
    setMaxTranslationChars(settings.maxTranslationChars);
    setDomainOptions(settings.domainOptions);
  }, [settings]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setPreferredLanguage(profile.preferredLanguage || selectedLanguage || 'Gondi');
    }
  }, [profile, selectedLanguage]);

  useEffect(() => {
    (async () => {
      try {
        const [logs, docs] = await Promise.all([
          firebaseUser
            ? dbService.listAuditLogs(isBootstrapAdmin ? undefined : firebaseUser.uid)
            : Promise.resolve([]),
          apiClient.fetchApiDocs(),
        ]);
        setAudits(logs);
        setApiDocs(docs);
      } catch (e) {
        setErr(formatErrorMessage(e, 'Failed to load settings diagnostics.'));
      }
    })();
  }, [firebaseUser, isBootstrapAdmin]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      await dbService.savePlatformSettings({
        id: 'platform',
        ocrMaxSizeMb: Math.max(1, Math.min(500, Math.round(ocrMaxSizeMb))),
        videoMaxSizeMb: Math.max(1, Math.min(2000, Math.round(videoMaxSizeMb))),
        maxTranslationChars: Math.max(100, Math.min(50000, Math.round(maxTranslationChars))),
        domainOptions: domainOptions.length > 0 ? domainOptions : ['General'],
        updatedBy: firebaseUser.uid,
      });

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Updated Platform Settings',
        entityType: 'settings',
        entityId: 'platform',
        details: `OCR=${ocrMaxSizeMb}MB, Video=${videoMaxSizeMb}MB, Chars=${maxTranslationChars}, Domains=${domainOptions.length}`,
      });

      await refreshSharedData();
      setMsg('Platform settings and Shoonya domain taxonomy saved.');
      showToast('Platform settings saved.', 'success');
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to save platform settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !displayName.trim()) return;
    setSavingProfile(true);
    setErr(null);
    try {
      await dbService.updateOwnProfilePreferences({
        uid: firebaseUser.uid,
        displayName: displayName.trim(),
        preferredLanguage,
      });
      setSelectedLanguage(preferredLanguage);
      await refreshSharedData();
      showToast('Profile and preferred language saved.', 'success');
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to update profile preferences.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const addDomain = () => {
    const clean = newDomain.trim();
    if (!clean || domainOptions.includes(clean)) return;
    setDomainOptions((prev) => [...prev, clean]);
    setNewDomain('');
  };

  const removeDomain = (domain: string) => {
    if (domainOptions.length <= 1) return;
    setDomainOptions((prev) => prev.filter((d) => d !== domain));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Platform Settings &amp; API Reference</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Configure upload thresholds, manage Shoonya domain classification taxonomy, inspect audit logs, and browse backend API endpoints.
        </p>
      </div>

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

      {/* Personal Profile & Preferred Language */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">My Profile &amp; Language Preferences</h2>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Display Name</label>
            <input
              required
              type="text"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Default Working Language</label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {languages.filter((l) => l.active).map((l) => (
                <option key={l.id} value={l.englishName}>
                  {l.englishName} ({l.nativeName})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Account Role</label>
            <input
              disabled
              value={profile?.role || 'Annotator'}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-500"
            />
          </div>
        </div>
      </form>

      {/* Limits & Domain Taxonomy */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SettingsIcon className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Processing Limits &amp; Domain Options</h2>
          </div>
          {isAdmin && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">OCR Upload Limit (MB)</label>
            <input
              type="number"
              min={1}
              max={500}
              disabled={!isAdmin}
              value={ocrMaxSizeMb}
              onChange={(e) => setOcrMaxSizeMb(Number(e.target.value))}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Video Subtitle Limit (MB)</label>
            <input
              type="number"
              min={1}
              max={2000}
              disabled={!isAdmin}
              value={videoMaxSizeMb}
              onChange={(e) => setVideoMaxSizeMb(Number(e.target.value))}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Max Translation Characters</label>
            <input
              type="number"
              min={100}
              max={50000}
              disabled={!isAdmin}
              value={maxTranslationChars}
              onChange={(e) => setMaxTranslationChars(Number(e.target.value))}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold">
              Shoonya Sentence Domain Taxonomy ({domainOptions.length})
            </span>
            {isAdmin && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="Add custom domain..."
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={addDomain}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {domainOptions.map((dom) => (
              <div
                key={dom}
                className="flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                <span className="truncate">{dom}</span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => removeDomain(dom)}
                    className="text-slate-400 hover:text-red-600 shrink-0"
                    aria-label={`Remove ${dom}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* REST API Documentation */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">REST API Endpoints (/api/docs)</h2>
          </div>
          {apiDocs && (
            <span className="text-[11px] font-mono text-slate-500">v{apiDocs.version}</span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Method</th>
                <th className="py-2 pr-4 font-medium">Endpoint</th>
                <th className="py-2 pr-4 font-medium">Auth</th>
                <th className="py-2 font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {apiDocs?.endpoints.map((ep) => (
                <tr key={`${ep.method}-${ep.path}`}>
                  <td className="py-2 pr-4 font-mono font-semibold text-blue-700 dark:text-blue-400">
                    {ep.method}
                  </td>
                  <td className="py-2 pr-4 font-mono">{ep.path}</td>
                  <td className="py-2 pr-4">{ep.auth ? 'Bearer Token' : 'Public'}</td>
                  <td className="py-2 text-slate-600 dark:text-slate-300">{ep.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit Logs */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <h2 className="text-sm font-semibold">Recent Activity &amp; Audit Trail ({audits.length})</h2>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Actor</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Action</th>
                <th className="py-2 pr-4 font-medium">Entity</th>
                <th className="py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-4 font-medium">{a.actorName || a.actorId}</td>
                  <td className="py-2 pr-4 text-slate-500">{a.actorRole}</td>
                  <td className="py-2 pr-4 font-semibold">{a.action}</td>
                  <td className="py-2 pr-4 font-mono text-[11px]">
                    {a.entityType}/{a.entityId}
                  </td>
                  <td className="py-2 text-slate-500">{a.details || '—'}</td>
                </tr>
              ))}
              {audits.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No audit log entries recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

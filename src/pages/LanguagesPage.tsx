import React, { useMemo, useState } from 'react';
import { Globe2, Plus, Check, X, Edit2, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { dbService } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import { StatusText } from '../components/StatusText.tsx';
import type { LanguageEntry } from '../types/platform.ts';

export const LanguagesPage: React.FC = () => {
  const { firebaseUser, profile, effectiveRole, languages, refreshSharedData } = useAuth();
  const isAdmin = effectiveRole === 'Administrator';

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [englishName, setEnglishName] = useState('');
  const [nativeName, setNativeName] = useState('');
  const [isoCode, setIsoCode] = useState('');
  const [script, setScript] = useState('Devanagari');
  const [supportsTranslation, setSupportsTranslation] = useState(true);
  const [supportsAsr, setSupportsAsr] = useState(true);
  const [supportsTts, setSupportsTts] = useState(true);
  const [supportsOcr, setSupportsOcr] = useState(true);
  const [active, setActive] = useState(true);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [capFilter, setCapFilter] = useState<'all' | 'translation' | 'asr' | 'tts' | 'ocr'>('all');

  const filteredLanguages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return languages.filter((l) => {
      if (capFilter === 'translation' && !l.supportsTranslation) return false;
      if (capFilter === 'asr' && !l.supportsAsr) return false;
      if (capFilter === 'tts' && !l.supportsTts) return false;
      if (capFilter === 'ocr' && !l.supportsOcr) return false;
      if (!q) return true;
      return (
        l.englishName.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.isoCode.toLowerCase().includes(q) ||
        l.script.toLowerCase().includes(q)
      );
    });
  }, [languages, search, capFilter]);

  const resetForm = () => {
    setEditingId(null);
    setEnglishName('');
    setNativeName('');
    setIsoCode('');
    setScript('Devanagari');
    setSupportsTranslation(true);
    setSupportsAsr(true);
    setSupportsTts(true);
    setSupportsOcr(true);
    setActive(true);
    setShowForm(false);
  };

  const openEdit = (lang: LanguageEntry) => {
    setEditingId(lang.id);
    setEnglishName(lang.englishName);
    setNativeName(lang.nativeName);
    setIsoCode(lang.isoCode);
    setScript(lang.script);
    setSupportsTranslation(lang.supportsTranslation);
    setSupportsAsr(lang.supportsAsr);
    setSupportsTts(lang.supportsTts);
    setSupportsOcr(lang.supportsOcr);
    setActive(lang.active);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    if (!englishName.trim() || !nativeName.trim() || !isoCode.trim() || !script.trim()) return;

    setErr(null);
    setMsg(null);
    try {
      const slug = isoCode
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '');
      const id = editingId || `lang-${slug || Date.now().toString(36)}`;
      const isNew = !editingId;

      await dbService.saveLanguage(
        {
          id,
          englishName: englishName.trim(),
          nativeName: nativeName.trim(),
          isoCode: isoCode.trim(),
          script: script.trim(),
          supportsTranslation,
          supportsAsr,
          supportsTts,
          supportsOcr,
          active,
        },
        isNew
      );

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: isNew ? 'Added Language to Registry' : 'Updated Language Metadata',
        entityType: 'language',
        entityId: id,
        details: `${englishName.trim()} (${isoCode.trim()})`,
      });

      setMsg(`${isNew ? 'Added' : 'Updated'} ${englishName.trim()} in the Language Registry.`);
      resetForm();
      await refreshSharedData();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to save language.'));
    }
  };

  const toggleCapability = async (
    lang: LanguageEntry,
    field: 'supportsTranslation' | 'supportsAsr' | 'supportsTts' | 'supportsOcr' | 'active'
  ) => {
    if (!firebaseUser || !isAdmin) return;
    setErr(null);
    try {
      const updated = { ...lang, [field]: !lang[field] };
      await dbService.saveLanguage(
        {
          id: updated.id,
          englishName: updated.englishName,
          nativeName: updated.nativeName,
          isoCode: updated.isoCode,
          script: updated.script,
          supportsTranslation: updated.supportsTranslation,
          supportsAsr: updated.supportsAsr,
          supportsTts: updated.supportsTts,
          supportsOcr: updated.supportsOcr,
          active: updated.active,
        },
        false
      );
      await refreshSharedData();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to update language capability.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Language Registry &amp; Capabilities</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure Indian tribal and regional languages with script metadata and module availability across Adivaani &amp; Shoonya.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showForm ? 'Close Form' : 'Add Language'}</span>
          </button>
        )}
      </div>

      {showForm && isAdmin && (
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold">
            {editingId ? `Edit Language (${editingId})` : 'Register New Language'}
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">English Name</label>
              <input
                required
                type="text"
                value={englishName}
                onChange={(e) => setEnglishName(e.target.value)}
                placeholder="e.g., Ho"
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Native Script Name</label>
              <input
                required
                type="text"
                value={nativeName}
                onChange={(e) => setNativeName(e.target.value)}
                placeholder="e.g., 𑢹𑣉 / हो"
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">ISO 639-3 Code</label>
              <input
                required
                type="text"
                value={isoCode}
                onChange={(e) => setIsoCode(e.target.value)}
                placeholder="e.g., hoc"
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Primary Script</label>
              <input
                required
                type="text"
                value={script}
                onChange={(e) => setScript(e.target.value)}
                placeholder="e.g., Warang Citi / Devanagari"
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            {[
              { label: 'Translation', checked: supportsTranslation, set: setSupportsTranslation },
              { label: 'Speech-to-Text (ASR)', checked: supportsAsr, set: setSupportsAsr },
              { label: 'Text-to-Speech (TTS)', checked: supportsTts, set: setSupportsTts },
              { label: 'OCR Recognition', checked: supportsOcr, set: setSupportsOcr },
              { label: 'Active in Selectors', checked: active, set: setActive },
            ].map((item) => (
              <label key={item.label} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.set(e.target.checked)}
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs rounded-lg bg-blue-700 text-white font-semibold"
            >
              {editingId ? 'Save Changes' : 'Register Language'}
            </button>
          </div>
        </form>
      )}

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

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">
              Registered Languages ({filteredLanguages.length} of {languages.length})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter name, ISO, script..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <select
              value={capFilter}
              onChange={(e) => setCapFilter(e.target.value as 'all' | 'translation' | 'asr' | 'tts' | 'ocr')}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Capabilities</option>
              <option value="translation">Supports Translation</option>
              <option value="asr">Supports ASR</option>
              <option value="tts">Supports TTS</option>
              <option value="ocr">Supports OCR</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Language</th>
                <th className="py-2 pr-4 font-medium">Native</th>
                <th className="py-2 pr-4 font-medium">ISO</th>
                <th className="py-2 pr-4 font-medium">Script</th>
                <th className="py-2 pr-4 font-medium text-center">Translation</th>
                <th className="py-2 pr-4 font-medium text-center">ASR</th>
                <th className="py-2 pr-4 font-medium text-center">TTS</th>
                <th className="py-2 pr-4 font-medium text-center">OCR</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                {isAdmin && <th className="py-2 font-medium text-right">Edit</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLanguages.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-4 font-semibold">{l.englishName}</td>
                  <td className="py-2.5 pr-4">{l.nativeName}</td>
                  <td className="py-2.5 pr-4 font-mono">{l.isoCode}</td>
                  <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">{l.script}</td>
                  {(
                    ['supportsTranslation', 'supportsAsr', 'supportsTts', 'supportsOcr'] as const
                  ).map((cap) => (
                    <td key={cap} className="py-2.5 pr-4 text-center">
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => toggleCapability(l, cap)}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-default"
                      >
                        {l[cap] ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 mx-auto" />
                        ) : (
                          <X className="w-3.5 h-3.5 text-slate-400 mx-auto" />
                        )}
                      </button>
                    </td>
                  ))}
                  <td className="py-2.5 pr-4">
                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => toggleCapability(l, 'active')}
                      className="disabled:cursor-default"
                    >
                      <StatusText status={l.active ? 'Active' : 'Archived'} />
                    </button>
                  </td>
                  {isAdmin && (
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(l)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

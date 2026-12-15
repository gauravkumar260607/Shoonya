import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Plus,
  Search,
  Trash2,
  Volume2,
  Download,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { apiClient } from '../services/apiClient.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import type { SavedPhrase } from '../types/platform.ts';

export const SavedPhrasesPage: React.FC = () => {
  const { firebaseUser, languages } = useAuth();
  const { showToast } = useToast();

  const [phrases, setPhrases] = useState<SavedPhrase[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [sourceLanguage, setSourceLanguage] = useState('Santali');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [category, setCategory] = useState('Everyday');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedPhrase | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeLanguages = languages.filter((l) => l.active);

  const loadPhrases = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const list = await dbService.listSavedPhrases(firebaseUser.uid);
      setPhrases(list);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to load saved phrases.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPhrases();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return phrases;
    return phrases.filter(
      (p) =>
        p.sourceText.toLowerCase().includes(q) ||
        p.translatedText.toLowerCase().includes(q) ||
        p.sourceLanguage.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
    );
  }, [phrases, search]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !sourceText.trim() || !translatedText.trim()) return;
    setSaving(true);
    try {
      await dbService.createSavedPhrase({
        id: makeId('phr'),
        userId: firebaseUser.uid,
        sourceLanguage,
        targetLanguage,
        sourceText: sourceText.trim(),
        translatedText: translatedText.trim(),
        category: category.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      showToast('Added phrase to your phrasebook.', 'success');
      setShowAdd(false);
      setSourceText('');
      setTranslatedText('');
      setNotes('');
      await loadPhrases();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to save phrase.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await dbService.deleteSavedPhrase(deleteTarget.id);
      showToast('Removed phrase from phrasebook.', 'success');
      setDeleteTarget(null);
      await loadPhrases();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to delete phrase.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSpeak = async (p: SavedPhrase) => {
    setSpeakingId(p.id);
    try {
      const res = await apiClient.textToSpeech({
        text: p.sourceText.slice(0, 300),
        language: p.sourceLanguage,
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      await audio.play();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Speech synthesis failed.'), 'error');
    } finally {
      setSpeakingId(null);
    }
  };

  const handleExportCsv = () => {
    const header = ['sourceLanguage', 'targetLanguage', 'sourceText', 'translatedText', 'category', 'notes'];
    const escape = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
    const rows = [
      header.join(','),
      ...filtered.map((p) =>
        [p.sourceLanguage, p.targetLanguage, p.sourceText, p.translatedText, p.category || '', p.notes || '']
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'adivaani_saved_phrases.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Saved Phrases</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Personal bilingual phrasebook synced across your translations, dictionary lookups, and Jago AI sessions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Phrase</span>
          </button>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your saved phrases..."
          className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
        />
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading your phrasebook...</span>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-start justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1 min-w-[240px]">
                <div className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                  {p.sourceLanguage} → {p.targetLanguage}
                  {p.category ? ` · ${p.category}` : ''}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {p.sourceText}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {p.translatedText}
                </div>
                {p.notes && (
                  <div className="text-[11px] text-slate-500 italic">{p.notes}</div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  title="Listen"
                  disabled={speakingId === p.id}
                  onClick={() => handleSpeak(p)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {speakingId === p.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  title="Delete phrase"
                  onClick={() => setDeleteTarget(p)}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Bookmark className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium">Your phrasebook is empty</p>
          <p className="text-xs text-slate-500">
            Save translations from Text-to-Text, Dictionary, Learn, or Jago AI Assistant.
          </p>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleAdd}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xl"
          >
            <h2 className="text-base font-display font-bold">Add Saved Phrase</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Source Language</label>
                <select
                  value={sourceLanguage}
                  onChange={(e) => setSourceLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {activeLanguages.map((l) => (
                    <option key={l.id} value={l.englishName}>
                      {l.englishName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Target Language</label>
                <select
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {activeLanguages.map((l) => (
                    <option key={l.id} value={l.englishName}>
                      {l.englishName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Source Text</label>
              <textarea
                required
                rows={2}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Translated Text</label>
              <textarea
                required
                rows={2}
                value={translatedText}
                onChange={(e) => setTranslatedText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Phrase</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Remove saved phrase?"
        message="Remove this phrase from your personal phrasebook?"
        confirmLabel="Remove"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

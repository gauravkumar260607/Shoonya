import React, { useEffect, useMemo, useState } from 'react';
import {
  GraduationCap,
  Plus,
  Search,
  Volume2,
  Trash2,
  BookOpen,
  Loader2,
  BookmarkPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { apiClient } from '../services/apiClient.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import type { DictionaryEntry, LanguageResource } from '../types/platform.ts';

export const LearnPage: React.FC = () => {
  const { firebaseUser, profile, languages, effectiveRole } = useAuth();
  const { showToast } = useToast();

  const [resources, setResources] = useState<LanguageResource[]>([]);
  const [dictEntries, setDictEntries] = useState<DictionaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [languageFilter, setLanguageFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('Santali');
  const [script, setScript] = useState('Ol Chiki');
  const [category, setCategory] = useState<'primer' | 'grammar'>('primer');
  const [content, setContent] = useState('');
  const [translation, setTranslation] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<LanguageResource | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeLanguages = languages.filter((l) => l.active);

  const loadData = async () => {
    setLoading(true);
    try {
      const [allRes, allDict] = await Promise.all([
        dbService.listLanguageResources(),
        dbService.listDictionaryEntries(),
      ]);
      setResources(allRes.filter((r) => r.category === 'primer' || r.category === 'grammar'));
      setDictEntries(allDict);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to load learning guides.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((r) => {
      if (languageFilter !== 'All' && r.language !== languageFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.content.toLowerCase().includes(q) ||
        (r.translation || '').toLowerCase().includes(q)
      );
    });
  }, [resources, languageFilter, search]);

  const filteredCards = useMemo(() => {
    return dictEntries.filter((d) => languageFilter === 'All' || d.language === languageFilter).slice(0, 6);
  }, [dictEntries, languageFilter]);

  const handleAddPrimer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      await dbService.createLanguageResource({
        id: makeId('res'),
        title: title.trim(),
        category,
        language,
        script: script.trim() || undefined,
        content: content.trim(),
        translation: translation.trim() || undefined,
        authorName: profile?.displayName,
        ownerId: firebaseUser.uid,
        isShared: true,
      });
      showToast('Published learning guide.', 'success');
      setShowAdd(false);
      setTitle('');
      setContent('');
      setTranslation('');
      await loadData();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to publish learning guide.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await dbService.deleteLanguageResource(deleteTarget.id);
      showToast(`Deleted "${deleteTarget.title}".`, 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Delete failed.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSpeak = async (id: string, text: string, lang: string) => {
    setSpeakingId(id);
    try {
      const res = await apiClient.textToSpeech({ text: text.slice(0, 250), language: lang });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      await audio.play();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Unable to play audio.'), 'error');
    } finally {
      setSpeakingId(null);
    }
  };

  const handleSaveCard = async (card: DictionaryEntry) => {
    if (!firebaseUser) return;
    try {
      await dbService.createSavedPhrase({
        id: makeId('phr'),
        userId: firebaseUser.uid,
        sourceLanguage: card.language,
        targetLanguage: card.targetLanguage || 'English',
        sourceText: card.word,
        translatedText: card.translation || card.meaning,
        category: 'Primer Flashcard',
        notes: card.exampleSentence,
      });
      showToast(`Saved "${card.word}" to Saved Phrases.`, 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to save phrase.'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Learn Tribal Languages</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Script primers, grammar notes, and interactive vocabulary cards across Indian tribal languages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Contribute Primer</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid md:grid-cols-12 gap-3">
        <div className="md:col-span-8 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search script guides, greetings, or grammar lessons..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <div className="md:col-span-4">
          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">All Tribal Languages</option>
            {activeLanguages.map((l) => (
              <option key={l.id} value={l.englishName}>
                {l.englishName} ({l.nativeName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Interactive Phrase Practice Cards */}
      {filteredCards.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Quick Vocabulary &amp; Pronunciation Practice
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredCards.map((card) => (
              <div
                key={card.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                    {card.language} · {card.partOfSpeech}
                  </div>
                  <div className="text-sm font-bold mt-1">{card.word}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {card.translation || card.meaning}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={speakingId === card.id}
                    onClick={() => handleSpeak(card.id, card.word, card.language)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700"
                  >
                    {speakingId === card.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>Listen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveCard(card)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Save Phrase</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Primers & Grammar Guides */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          Script Primers &amp; Grammar Lessons ({filteredResources.length})
        </h2>

        {loading ? (
          <div className="py-10 text-xs text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading primers...</span>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredResources.map((item) => {
              const canDelete =
                effectiveRole === 'Administrator' || item.ownerId === firebaseUser?.uid;
              return (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-500 capitalize">
                        {item.language} · {item.category}
                        {item.script ? ` · ${item.script}` : ''}
                      </div>
                      <h3 className="text-sm font-display font-bold mt-0.5">{item.title}</h3>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        title="Delete primer"
                        onClick={() => setDeleteTarget(item)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {item.content}
                  </p>

                  {item.translation && (
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Summary / Gloss: </span>
                      {item.translation}
                    </div>
                  )}

                  {item.authorName && (
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <BookOpen className="w-3 h-3" />
                      <span>Contributed by {item.authorName}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!loading && filteredResources.length === 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
            <GraduationCap className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium">No learning primers match your filter</p>
          </div>
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddPrimer}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-display font-bold">Contribute Learning Primer</h2>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Lesson Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Basic Mundari Counting & Numerals"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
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
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'primer' | 'grammar')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="primer">Script / Phrase Primer</option>
                  <option value="grammar">Grammar Guide</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Script</label>
                <input
                  value={script}
                  onChange={(e) => setScript(e.target.value)}
                  placeholder="e.g., Ol Chiki"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Lesson Content</label>
              <textarea
                required
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write phrases, phonetic hints, or grammar rules..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">English / Hindi Gloss</label>
              <input
                value={translation}
                onChange={(e) => setTranslation(e.target.value)}
                placeholder="Optional summary or translation notes"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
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
                <span>Publish Guide</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete learning primer?"
        message={`Remove "${deleteTarget?.title}" from the Learn archive?`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

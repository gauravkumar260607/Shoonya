import React, { useEffect, useMemo, useState } from 'react';
import {
  BookA,
  Plus,
  Search,
  Volume2,
  Edit3,
  Trash2,
  Download,
  Loader2,
  BookmarkPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { ConfirmModal } from '../../components/ConfirmModal.tsx';
import { dbService, makeId } from '../../services/dbService.ts';
import { apiClient } from '../../services/apiClient.ts';
import { formatErrorMessage } from '../../lib/firestoreError.ts';
import type { DictionaryEntry } from '../../types/platform.ts';

const PARTS_OF_SPEECH = [
  'Noun',
  'Noun Phrase',
  'Noun / Greeting',
  'Verb',
  'Adjective / Adverb',
  'Pronoun',
  'Interjection',
  'Phrase',
];

export const DictionaryPage: React.FC = () => {
  const { firebaseUser, languages, settings, effectiveRole } = useAuth();
  const { showToast } = useToast();

  const [entries, setEntries] = useState<DictionaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [languageFilter, setLanguageFilter] = useState('All');
  const [posFilter, setPosFilter] = useState('All');

  const [showModal, setShowModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DictionaryEntry | null>(null);
  const [word, setWord] = useState('');
  const [language, setLanguage] = useState('Santali');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [partOfSpeech, setPartOfSpeech] = useState('Noun');
  const [meaning, setMeaning] = useState('');
  const [translation, setTranslation] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [domain, setDomain] = useState('General');
  const [saving, setSaving] = useState(false);

  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DictionaryEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeLanguages = languages.filter((l) => l.active);

  const loadEntries = async () => {
    setLoading(true);
    try {
      const list = await dbService.listDictionaryEntries();
      setEntries(list);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to load dictionary entries.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEntries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (languageFilter !== 'All' && e.language !== languageFilter) return false;
      if (posFilter !== 'All' && e.partOfSpeech !== posFilter) return false;
      if (!q) return true;
      return (
        e.word.toLowerCase().includes(q) ||
        e.meaning.toLowerCase().includes(q) ||
        (e.translation || '').toLowerCase().includes(q) ||
        (e.exampleSentence || '').toLowerCase().includes(q)
      );
    });
  }, [entries, search, languageFilter, posFilter]);

  const openCreateModal = () => {
    setEditingEntry(null);
    setWord('');
    setLanguage(activeLanguages.find((l) => l.englishName === 'Santali')?.englishName || 'Santali');
    setTargetLanguage('English');
    setPartOfSpeech('Noun');
    setMeaning('');
    setTranslation('');
    setExampleSentence('');
    setDomain('General');
    setShowModal(true);
  };

  const openEditModal = (entry: DictionaryEntry) => {
    setEditingEntry(entry);
    setWord(entry.word);
    setLanguage(entry.language);
    setTargetLanguage(entry.targetLanguage || 'English');
    setPartOfSpeech(entry.partOfSpeech);
    setMeaning(entry.meaning);
    setTranslation(entry.translation || '');
    setExampleSentence(entry.exampleSentence || '');
    setDomain(entry.domain || 'General');
    setShowModal(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !word.trim() || !meaning.trim()) {
      showToast('Word and meaning are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingEntry) {
        await dbService.updateDictionaryEntry(editingEntry.id, {
          word: word.trim(),
          language,
          targetLanguage,
          partOfSpeech,
          meaning: meaning.trim(),
          translation: translation.trim() || undefined,
          exampleSentence: exampleSentence.trim() || undefined,
          domain,
        });
        showToast('Dictionary entry updated.', 'success');
      } else {
        await dbService.createDictionaryEntry({
          id: makeId('dict'),
          word: word.trim(),
          language,
          targetLanguage,
          partOfSpeech,
          meaning: meaning.trim(),
          translation: translation.trim() || undefined,
          exampleSentence: exampleSentence.trim() || undefined,
          domain,
          ownerId: firebaseUser.uid,
          isShared: true,
        });
        showToast('Added word to the Adivaani dictionary.', 'success');
      }
      setShowModal(false);
      await loadEntries();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to save dictionary entry.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await dbService.deleteDictionaryEntry(deleteTarget.id);
      showToast(`Deleted "${deleteTarget.word}" from dictionary.`, 'success');
      setDeleteTarget(null);
      await loadEntries();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to delete entry.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handlePronounce = async (entry: DictionaryEntry) => {
    setSpeakingId(entry.id);
    try {
      const res = await apiClient.textToSpeech({
        text: entry.word,
        language: entry.language,
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      await audio.play();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Unable to synthesize pronunciation.'), 'error');
    } finally {
      setSpeakingId(null);
    }
  };

  const handleSaveToPhrasebook = async (entry: DictionaryEntry) => {
    if (!firebaseUser) return;
    try {
      await dbService.createSavedPhrase({
        id: makeId('phr'),
        userId: firebaseUser.uid,
        sourceLanguage: entry.language,
        targetLanguage: entry.targetLanguage || 'English',
        sourceText: entry.word,
        translatedText: entry.translation || entry.meaning,
        category: entry.domain || 'Dictionary',
        notes: entry.exampleSentence || entry.meaning,
      });
      showToast(`Saved "${entry.word}" to your personal phrasebook.`, 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Could not save phrase.'), 'error');
    }
  };

  const handleExportCsv = () => {
    const header = ['word', 'language', 'targetLanguage', 'partOfSpeech', 'meaning', 'translation', 'exampleSentence', 'domain'];
    const escape = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...filtered.map((e) =>
        [
          e.word,
          e.language,
          e.targetLanguage || '',
          e.partOfSpeech,
          e.meaning,
          e.translation || '',
          e.exampleSentence || '',
          e.domain || '',
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'adivaani_dictionary.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const canModify = (entry: DictionaryEntry) =>
    effectiveRole === 'Administrator' || entry.ownerId === firebaseUser?.uid;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Tribal Language Dictionary</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Search verified lexical entries, cross-language glosses, example usage, and spoken pronunciations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Word</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tribal words, Hindi/English meanings, or example sentences..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">All Languages</option>
            {activeLanguages.map((l) => (
              <option key={l.id} value={l.englishName}>
                {l.englishName} ({l.nativeName})
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={posFilter}
            onChange={(e) => setPosFilter(e.target.value)}
            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="All">All Parts of Speech</option>
            {PARTS_OF_SPEECH.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Entries Grid */}
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading dictionary lexicon...</span>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((entry) => (
            <div
              key={entry.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                      {entry.word}
                    </h2>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {entry.language} · {entry.partOfSpeech}
                      {entry.domain ? ` · ${entry.domain}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Listen to pronunciation"
                      disabled={speakingId === entry.id}
                      onClick={() => handlePronounce(entry)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      {speakingId === entry.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Save to Saved Phrases"
                      onClick={() => handleSaveToPhrasebook(entry)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>
                    {canModify(entry) && (
                      <>
                        <button
                          type="button"
                          title="Edit entry"
                          onClick={() => openEditModal(entry)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete entry"
                          onClick={() => setDeleteTarget(entry)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {entry.meaning}
                </p>

                {entry.translation && (
                  <div className="text-xs text-blue-700 dark:text-blue-400 font-medium">
                    Translation ({entry.targetLanguage || 'English'}): {entry.translation}
                  </div>
                )}

                {entry.exampleSentence && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-500">Example: </span>
                    {entry.exampleSentence}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <BookA className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium">No matching dictionary entries</p>
          <p className="text-xs text-slate-500">
            Adjust search terms or contribute a new tribal word entry.
          </p>
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEntry}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-display font-bold">
              {editingEntry ? 'Edit Dictionary Entry' : 'Add Dictionary Word'}
            </h2>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Headword / Native Script</label>
                <input
                  required
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  placeholder="e.g., ᱥᱟᱹᱜᱩᱱ (Sagun)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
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
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Part of Speech</label>
                <select
                  value={partOfSpeech}
                  onChange={(e) => setPartOfSpeech(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PARTS_OF_SPEECH.map((p) => (
                    <option key={p} value={p}>
                      {p}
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
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Domain</label>
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {settings.domainOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Meaning / Definition</label>
              <textarea
                required
                rows={2}
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
                placeholder="Clear definition and usage notes..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Direct Translation</label>
              <input
                value={translation}
                onChange={(e) => setTranslation(e.target.value)}
                placeholder="Equivalent Hindi/English term..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Example Sentence</label>
              <textarea
                rows={2}
                value={exampleSentence}
                onChange={(e) => setExampleSentence(e.target.value)}
                placeholder="Sample sentence illustrating context..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingEntry ? 'Save Changes' : 'Add Entry'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete dictionary entry?"
        message={`Remove "${deleteTarget?.word}" from the shared tribal language dictionary? This cannot be undone.`}
        confirmLabel="Delete Entry"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

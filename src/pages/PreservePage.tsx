import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Plus,
  Search,
  Trash2,
  Edit3,
  Upload,
  Loader2,
  Music,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { dbService, makeId } from '../services/dbService.ts';
import { apiClient } from '../services/apiClient.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import type { LanguageResource, ResourceCategory } from '../types/platform.ts';

const CATEGORIES: { value: ResourceCategory; label: string }[] = [
  { value: 'folklore', label: 'Folklore & Oral History' },
  { value: 'song', label: 'Traditional Song' },
  { value: 'proverb', label: 'Proverb & Idiom' },
  { value: 'primer', label: 'Learning Primer' },
  { value: 'grammar', label: 'Grammar Note' },
  { value: 'other', label: 'Other Cultural Record' },
];

export const PreservePage: React.FC = () => {
  const { firebaseUser, profile, languages, effectiveRole } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<LanguageResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ResourceCategory>('all');
  const [languageFilter, setLanguageFilter] = useState('All');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<LanguageResource | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ResourceCategory>('folklore');
  const [language, setLanguage] = useState('Gondi');
  const [script, setScript] = useState('Devanagari');
  const [content, setContent] = useState('');
  const [translation, setTranslation] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<LanguageResource | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeLanguages = languages.filter((l) => l.active);

  const loadResources = async () => {
    setLoading(true);
    try {
      const list = await dbService.listLanguageResources();
      setItems(list);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to load preservation archive.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (languageFilter !== 'All' && item.language !== languageFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        (item.translation || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter, languageFilter]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setCategory('folklore');
    setLanguage('Gondi');
    setScript('Devanagari');
    setContent('');
    setTranslation('');
    setMediaUrl('');
    setShowModal(true);
  };

  const openEdit = (item: LanguageResource) => {
    setEditing(item);
    setTitle(item.title);
    setCategory(item.category);
    setLanguage(item.language);
    setScript(item.script || '');
    setContent(item.content);
    setTranslation(item.translation || '');
    setMediaUrl(item.mediaUrl || '');
    setShowModal(true);
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingMedia(true);
    try {
      const uploaded = await apiClient.uploadFile(file, 50);
      await dbService.createFileMetadata({
        id: uploaded.fileId,
        fileName: uploaded.fileName,
        originalName: uploaded.originalName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        category: uploaded.category,
        storageKey: uploaded.storageKey,
        downloadUrl: uploaded.downloadUrl,
        uploadedBy: firebaseUser.uid,
        isShared: true,
      });
      setMediaUrl(uploaded.downloadUrl);
      showToast(`Attached ${uploaded.originalName}`, 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to upload media attachment.'), 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await dbService.updateLanguageResource(editing.id, {
          title: title.trim(),
          category,
          language,
          script: script.trim() || undefined,
          content: content.trim(),
          translation: translation.trim() || undefined,
          mediaUrl: mediaUrl.trim() || undefined,
        });
        showToast('Archive item updated.', 'success');
      } else {
        await dbService.createLanguageResource({
          id: makeId('res'),
          title: title.trim(),
          category,
          language,
          script: script.trim() || undefined,
          content: content.trim(),
          translation: translation.trim() || undefined,
          mediaUrl: mediaUrl.trim() || undefined,
          authorName: profile?.displayName,
          ownerId: firebaseUser.uid,
          isShared: true,
        });
        showToast('Added record to Cultural Preservation Archive.', 'success');
      }
      setShowModal(false);
      await loadResources();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to save archive record.'), 'error');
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
      await loadResources();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Delete failed.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Cultural Preservation Archive</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Document and preserve folklore, harvest songs, proverbs, oral narratives, and grammar traditions.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Preserve Record</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search folklore, songs, proverbs, or translations..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ResourceCategory)}
            className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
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
                {l.englishName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading preservation archive...</span>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const canModify =
              effectiveRole === 'Administrator' || item.ownerId === firebaseUser?.uid;
            const isAudio =
              item.mediaUrl && /\.(wav|mp3|webm|ogg)$/i.test(item.mediaUrl);
            return (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-blue-700 dark:text-blue-400 capitalize">
                      {item.language} · {item.category}
                      {item.script ? ` · ${item.script}` : ''}
                    </div>
                    <h2 className="text-sm font-display font-bold mt-0.5">{item.title}</h2>
                  </div>
                  {canModify && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {item.content}
                </p>

                {item.translation && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Translation / Cultural Context: </span>
                    {item.translation}
                  </div>
                )}

                {item.mediaUrl && isAudio && (
                  <div className="pt-1">
                    <div className="text-[11px] text-slate-500 flex items-center gap-1 mb-1">
                      <Music className="w-3 h-3" />
                      <span>Field Recording</span>
                    </div>
                    <audio controls src={item.mediaUrl} className="w-full h-9" />
                  </div>
                )}

                {item.authorName && (
                  <div className="text-[11px] text-slate-400">
                    Documented by {item.authorName}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Archive className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium">No archival items match your search</p>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-display font-bold">
              {editing ? 'Edit Cultural Record' : 'Add to Preservation Archive'}
            </h2>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Traditional Gondi Rain Invocation Song"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ResourceCategory)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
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
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Script</label>
                <input
                  value={script}
                  onChange={(e) => setScript(e.target.value)}
                  placeholder="Devanagari"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Original Text / Oral Content</label>
              <textarea
                required
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Transcribe song lyrics, proverb, folklore narrative, or primer..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Translation &amp; Context</label>
              <textarea
                rows={2}
                value={translation}
                onChange={(e) => setTranslation(e.target.value)}
                placeholder="Hindi/English translation and community context..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                {uploadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{uploadingMedia ? 'Uploading...' : 'Attach Audio Recording'}</span>
                <input type="file" accept="audio/*" onChange={handleMediaUpload} className="hidden" />
              </label>
              {mediaUrl && <span className="text-[11px] text-emerald-600 truncate max-w-[220px]">{mediaUrl}</span>}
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
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editing ? 'Save Changes' : 'Save to Archive'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete cultural record?"
        message={`Remove "${deleteTarget?.title}" from the preservation archive?`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

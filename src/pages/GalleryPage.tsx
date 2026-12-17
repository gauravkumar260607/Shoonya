import React, { useEffect, useMemo, useState } from 'react';
import {
  Image as ImageIcon,
  Upload,
  Trash2,
  Download,
  Loader2,
  X,
  FileText,
  Music,
  Film,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { dbService } from '../services/dbService.ts';
import { apiClient, buildFileDownloadUrl } from '../services/apiClient.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import type { FileMetadata } from '../types/platform.ts';

export const GalleryPage: React.FC = () => {
  const { firebaseUser, effectiveRole } = useAuth();
  const { showToast } = useToast();

  const [files, setFiles] = useState<FileMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | FileMetadata['category']>('all');
  const [previewItem, setPreviewItem] = useState<FileMetadata | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileMetadata | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadFiles = async () => {
    setLoading(true);
    try {
      const list = await dbService.listFiles();
      setFiles(list);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to load media gallery.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (categoryFilter === 'all') return files;
    return files.filter((f) => f.category === categoryFilter);
  }, [files, categoryFilter]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    try {
      const uploaded = await apiClient.uploadFile(file, 100);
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
      showToast(`Uploaded "${uploaded.originalName}" to gallery.`, 'success');
      await loadFiles();
    } catch (err) {
      showToast(formatErrorMessage(err, 'Upload failed.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.deleteStoredFile(deleteTarget.storageKey);
      await dbService.deleteFileMetadata(deleteTarget.id);
      showToast(`Deleted "${deleteTarget.originalName}".`, 'success');
      if (previewItem?.id === deleteTarget.id) setPreviewItem(null);
      setDeleteTarget(null);
      await loadFiles();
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
          <h1 className="text-xl font-display font-bold">Cultural Media Gallery</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Browse field photos, scanned manuscripts, tribal speech recordings, and subtitled video assets.
          </p>
        </div>
        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          <span>{uploading ? 'Uploading...' : 'Upload Media Asset'}</span>
          <input
            type="file"
            accept="image/*,audio/*,video/*,.pdf"
            onChange={handleUpload}
            className="hidden"
          />
        </label>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', 'All Assets'],
            ['image', 'Images'],
            ['audio', 'Audio'],
            ['video', 'Video'],
            ['pdf', 'Documents (PDF)'],
          ] as const
        ).map(([cat, label]) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              categoryFilter === cat
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading media gallery...</span>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((f) => {
            const canDelete =
              effectiveRole === 'Administrator' || f.uploadedBy === firebaseUser?.uid;
            return (
              <div
                key={f.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div
                  onClick={() => setPreviewItem(f)}
                  className="aspect-video bg-slate-100 dark:bg-slate-950 flex items-center justify-center cursor-pointer overflow-hidden relative"
                >
                  {f.category === 'image' ? (
                    <img
                      src={f.downloadUrl}
                      alt={f.originalName}
                      className="w-full h-full object-cover"
                    />
                  ) : f.category === 'audio' ? (
                    <div className="p-4 w-full space-y-2 text-center">
                      <Music className="w-7 h-7 text-blue-700 dark:text-blue-400 mx-auto" />
                      <audio controls src={f.downloadUrl} className="w-full h-8" onClick={(e) => e.stopPropagation()} />
                    </div>
                  ) : f.category === 'video' ? (
                    <div className="flex flex-col items-center gap-1 text-slate-500">
                      <Film className="w-8 h-8 text-blue-700 dark:text-blue-400" />
                      <span className="text-[11px]">Click to preview video</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-500">
                      <FileText className="w-8 h-8 text-slate-500" />
                      <span className="text-[11px] uppercase font-mono">{f.category}</span>
                    </div>
                  )}
                </div>

                <div className="p-3.5 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{f.originalName}</div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {f.category} · {(f.sizeBytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={buildFileDownloadUrl(f.downloadUrl, f.originalName)}
                      download={f.originalName}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Download"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(f)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <ImageIcon className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium">No media assets in this category</p>
        </div>
      )}

      {/* Lightbox Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="text-xs font-semibold truncate">{previewItem.originalName}</div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center max-h-[70vh]">
              {previewItem.category === 'image' ? (
                <img
                  src={previewItem.downloadUrl}
                  alt={previewItem.originalName}
                  className="max-h-[62vh] object-contain"
                />
              ) : previewItem.category === 'pdf' ? (
                <iframe
                  title={previewItem.originalName}
                  src={previewItem.downloadUrl}
                  className="w-full h-[62vh] bg-white rounded"
                />
              ) : previewItem.category === 'video' ? (
                <video controls src={previewItem.downloadUrl} className="max-h-[62vh] w-full" />
              ) : previewItem.category === 'audio' ? (
                <audio controls src={previewItem.downloadUrl} className="w-full" />
              ) : (
                <div className="text-center text-white text-xs space-y-3 py-8">
                  <FileText className="w-8 h-8 mx-auto text-slate-300" />
                  <p>{previewItem.originalName}</p>
                  <a
                    href={buildFileDownloadUrl(previewItem.downloadUrl, previewItem.originalName)}
                    download={previewItem.originalName}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download File</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete gallery asset?"
        message={`Permanently delete "${deleteTarget?.originalName}" from storage and the media gallery?`}
        confirmLabel="Delete Asset"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

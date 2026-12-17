import React, { useEffect, useState, useCallback } from 'react';
import {
  FolderOpen,
  Upload,
  Download,
  Trash2,
  FileText,
  Film,
  Music,
  Image as ImageIcon,
  Archive,
  Eye,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { apiClient, buildFileDownloadUrl } from '../services/apiClient.ts';
import { dbService } from '../services/dbService.ts';
import { formatErrorMessage } from '../lib/firestoreError.ts';
import type { FileMetadata } from '../types/platform.ts';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FilesPage: React.FC = () => {
  const { firebaseUser, profile, effectiveRole, settings } = useAuth();
  const isAdmin = effectiveRole === 'Administrator';

  const [files, setFiles] = useState<FileMetadata[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileMetadata | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileMetadata | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    try {
      const list = await dbService.listFiles();
      setFiles(list);
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to load file registry.'));
    }
  }, []);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const uploadSingleFile = async (file: File) => {
    if (!firebaseUser) {
      setErr('Please sign in to upload assets.');
      return;
    }

    const lower = file.name.toLowerCase();
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(lower);
    const isDoc =
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      /\.(png|jpg|jpeg|webp|pdf|zip)$/i.test(lower);

    const maxMb = isVideo ? settings.videoMaxSizeMb || 100 : isDoc ? settings.ocrMaxSizeMb || 15 : 100;
    if (file.size > maxMb * 1024 * 1024) {
      setErr(`"${file.name}" exceeds the configured ${maxMb} MB limit.`);
      return;
    }

    setUploading(true);
    setErr(null);
    setMsg(null);
    try {
      const uploaded = await apiClient.uploadFile(file, maxMb);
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

      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Uploaded File',
        entityType: 'file',
        entityId: uploaded.fileId,
        details: `${uploaded.originalName} (${formatBytes(uploaded.sizeBytes)})`,
      });

      setMsg(`Uploaded ${uploaded.originalName} (${formatBytes(uploaded.sizeBytes)}) to storage.`);
      await loadFiles();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Upload failed.'));
    } finally {
      setUploading(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadSingleFile(file);
    }
    e.target.value = '';
  };

  const handleDeleteConfirm = async () => {
    const f = deleteTarget;
    if (!firebaseUser || !f) return;
    setDeleting(true);
    setErr(null);
    setMsg(null);
    try {
      await apiClient.deleteStoredFile(f.storageKey);
      await dbService.deleteFileMetadata(f.id);
      await dbService.logAudit({
        actorId: firebaseUser.uid,
        actorName: profile?.displayName,
        actorRole: effectiveRole,
        action: 'Deleted File',
        entityType: 'file',
        entityId: f.id,
        details: f.originalName,
      });
      setMsg(`Removed ${f.originalName}.`);
      setDeleteTarget(null);
      await loadFiles();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Failed to delete file.'));
    } finally {
      setDeleting(false);
    }
  };

  const filtered = files.filter((f) => categoryFilter === 'all' || f.category === categoryFilter);

  const CategoryIcon = ({ cat }: { cat: FileMetadata['category'] }) => {
    if (cat === 'image') return <ImageIcon className="w-4 h-4 text-blue-700 dark:text-blue-400" />;
    if (cat === 'audio') return <Music className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />;
    if (cat === 'video') return <Film className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />;
    if (cat === 'zip') return <Archive className="w-4 h-4 text-amber-700 dark:text-amber-400" />;
    return <FileText className="w-4 h-4 text-slate-600 dark:text-slate-400" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">File Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Central asset vault for uploaded OCR scans, PDFs, ZIP archives, audio recordings, TTS outputs, and video subtitles.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading...' : 'Upload Asset'}</span>
          <input type="file" className="hidden" onChange={handleUpload} disabled={uploading} />
        </label>
      </div>

      {/* Drag & Drop Quick Upload Bar */}
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) {
            void uploadSingleFile(dropped);
          }
        }}
        className={`block border-2 border-dashed rounded-xl px-4 py-4 text-center cursor-pointer transition-colors ${
          dragOver
            ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
            : 'border-slate-300 dark:border-slate-700 hover:border-blue-600 bg-white dark:bg-slate-900'
        }`}
      >
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {uploading
            ? 'Uploading file to central storage...'
            : 'Drag & drop any document, image, PDF, ZIP, audio, or video file here to upload'}
        </div>
        <input type="file" className="hidden" onChange={handleUpload} disabled={uploading} />
      </label>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
          {[
            { id: 'all', label: 'All Files' },
            { id: 'image', label: 'Images' },
            { id: 'pdf', label: 'PDF' },
            { id: 'zip', label: 'ZIP Archives' },
            { id: 'audio', label: 'Audio' },
            { id: 'video', label: 'Video' },
            { id: 'other', label: 'Other' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1 rounded-md font-medium ${
                categoryFilter === tab.id ? 'bg-white dark:bg-slate-800 shadow-sm' : 'text-slate-500'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 font-mono tabular-nums">
          {filtered.length} files
        </span>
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

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <FolderOpen className="w-6 h-6 text-slate-400" />
            <span>No uploaded files match the selected category.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">File</th>
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium">MIME Type</th>
                  <th className="py-2 pr-4 font-medium">Size</th>
                  <th className="py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((f) => {
                  const canDelete = isAdmin || f.uploadedBy === firebaseUser?.uid;
                  return (
                    <tr key={f.id}>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2">
                          <CategoryIcon cat={f.category} />
                          <div>
                            <div className="font-semibold">{f.originalName}</div>
                            <div className="text-[11px] font-mono text-slate-400">{f.storageKey}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 uppercase font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {f.category}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500">{f.mimeType}</td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{formatBytes(f.sizeBytes)}</td>
                      <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewFile(f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview</span>
                        </button>
                        <a
                          href={buildFileDownloadUrl(f.downloadUrl, f.originalName)}
                          download={f.originalName}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download</span>
                        </a>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(f)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline File Preview Modal */}
      {previewFile && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{previewFile.originalName}</div>
                <div className="text-[11px] font-mono text-slate-500">
                  {previewFile.mimeType} · {formatBytes(previewFile.sizeBytes)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildFileDownloadUrl(previewFile.downloadUrl, previewFile.originalName)}
                  download={previewFile.originalName}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center max-h-[75vh]">
              {previewFile.category === 'image' ? (
                <img
                  src={previewFile.downloadUrl}
                  alt={previewFile.originalName}
                  className="max-h-[65vh] object-contain"
                />
              ) : previewFile.category === 'pdf' ? (
                <iframe
                  title={previewFile.originalName}
                  src={previewFile.downloadUrl}
                  className="w-full h-[65vh] bg-white rounded border border-slate-200 dark:border-slate-800"
                />
              ) : previewFile.category === 'video' ? (
                <video controls src={previewFile.downloadUrl} className="max-h-[65vh] w-full" />
              ) : previewFile.category === 'audio' ? (
                <audio controls src={previewFile.downloadUrl} className="w-full" />
              ) : (
                <div className="text-center text-xs space-y-3 py-10 text-slate-600 dark:text-slate-300">
                  <Archive className="w-8 h-8 mx-auto text-slate-400" />
                  <p>Inline preview is not available for {previewFile.category.toUpperCase()} files. Use Download above to inspect locally.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete uploaded file?"
        message={`Permanently delete "${deleteTarget?.originalName}" from storage?`}
        confirmLabel="Delete File"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

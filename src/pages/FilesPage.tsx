import React, { useEffect, useState, useCallback } from 'react';
import { FolderOpen, Upload, Download, Trash2, FileText, Film, Music, Image as ImageIcon, Archive } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { apiClient } from '../services/apiClient.ts';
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

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setErr(null);
    setMsg(null);
    try {
      const maxMb = file.type.startsWith('video/')
        ? settings.videoMaxSizeMb
        : file.type.startsWith('image/') || file.type === 'application/pdf'
          ? settings.ocrMaxSizeMb
          : 100;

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

      setMsg(`Uploaded ${uploaded.originalName} to storage.`);
      await loadFiles();
    } catch (e) {
      setErr(formatErrorMessage(e, 'Upload failed.'));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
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
                        <a
                          href={f.downloadUrl}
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

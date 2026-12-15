import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  hasSupabaseAdminStorage,
  uploadBufferToSupabase,
  downloadBufferFromSupabase,
  deleteFromSupabaseStorage,
} from './supabaseService.ts';

export interface StoredFileResult {
  fileId: string;
  storageKey: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: 'image' | 'pdf' | 'zip' | 'audio' | 'video' | 'other';
  downloadUrl: string;
}

export interface StorageProvider {
  saveFile(params: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  }): Promise<StoredFileResult>;
  getFileStream(storageKey: string): { stream: fs.ReadStream; fullPath: string } | null;
  getRemoteBuffer(storageKey: string): Promise<{ buffer: Buffer; mimeType: string } | null>;
  deleteFile(storageKey: string): Promise<boolean>;
}

export function classifyMimeCategory(
  mimeType: string,
  originalName: string
): 'image' | 'pdf' | 'zip' | 'audio' | 'video' | 'other' {
  const lower = originalName.toLowerCase();
  if (mimeType.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) return 'image';
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (
    mimeType === 'application/zip' ||
    mimeType === 'application/x-zip-compressed' ||
    lower.endsWith('.zip')
  ) {
    return 'zip';
  }
  if (mimeType.startsWith('audio/') || /\.(wav|mp3|ogg|webm|m4a|flac)$/i.test(lower)) return 'audio';
  if (mimeType.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(lower)) return 'video';
  return 'other';
}

export class HybridStorageProvider implements StorageProvider {
  private baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = path.resolve(baseDir || path.join(process.cwd(), 'uploads'));
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  private resolveSafePath(storageKey: string): string | null {
    if (!storageKey || !/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
      return null;
    }
    const resolved = path.resolve(this.baseDir, storageKey);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      return null;
    }
    return resolved;
  }

  async saveFile(params: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
  }): Promise<StoredFileResult> {
    const fileId = `file-${crypto.randomUUID().slice(0, 12)}`;
    const safeExt = path.extname(params.originalName).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    const storageKey = `${fileId}${safeExt}`;
    const fullPath = this.resolveSafePath(storageKey);
    if (!fullPath) {
      throw new Error('Invalid storage path');
    }

    if (hasSupabaseAdminStorage()) {
      await uploadBufferToSupabase({
        storageKey,
        buffer: params.buffer,
        mimeType: params.mimeType,
      });
    }

    await fs.promises.writeFile(fullPath, params.buffer);
    const category = classifyMimeCategory(params.mimeType, params.originalName);

    return {
      fileId,
      storageKey,
      fileName: storageKey,
      originalName: params.originalName.slice(0, 240),
      mimeType: params.mimeType || 'application/octet-stream',
      sizeBytes: params.buffer.length,
      category,
      downloadUrl: `/api/files/${encodeURIComponent(storageKey)}`,
    };
  }

  getFileStream(storageKey: string): { stream: fs.ReadStream; fullPath: string } | null {
    const fullPath = this.resolveSafePath(storageKey);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return null;
    }
    return {
      stream: fs.createReadStream(fullPath),
      fullPath,
    };
  }

  async getRemoteBuffer(storageKey: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    if (!this.resolveSafePath(storageKey) || !hasSupabaseAdminStorage()) {
      return null;
    }
    return downloadBufferFromSupabase(storageKey);
  }

  async deleteFile(storageKey: string): Promise<boolean> {
    const fullPath = this.resolveSafePath(storageKey);
    if (!fullPath) return false;
    let deleted = false;
    if (hasSupabaseAdminStorage()) {
      deleted = await deleteFromSupabaseStorage(storageKey);
    }
    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
      deleted = true;
    }
    return deleted;
  }
}

export const storageProvider: StorageProvider = new HybridStorageProvider();
